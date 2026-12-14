import { isDeepStrictEqual } from "node:util";
import { Types } from "mongoose";
import { z } from "zod";
import { connect, transaction } from "@/lib/db";
import { check, requireValue } from "@/lib/errors";
import { authorize } from "@/lib/permissions";
import { plain } from "@/lib/query";
import { amount, text } from "@/lib/validation";
import { Batch, Classroom, Department, Semester, User } from "@/models";
import type { Actor } from "@/types/session";
import { record } from "./audit";

// These are transcriptions of college reports, independent of editable exams and GPA policies.
const percent = z.number().min(0).max(100);
const parts = z.strictObject({
  attendance: amount.nullable(),
  assessments: amount.nullable(),
  assignments: amount.nullable(),
});
const activityScore = z.strictObject({
  score: amount.nullable(),
  notation: z.literal("NA").nullable(),
  percent: percent.nullable(),
});
const rowInput = z.strictObject({
  roll: z.number().int().positive(),
  sourceName: text(),
  rosterName: text().optional(), // Explicitly reviewed spelling, used only during matching.
  attended: z.number().int().nonnegative().nullable(),
  held: z.number().int().positive().nullable(),
  attendancePercent: percent.nullable(),
  absent: z.boolean(),
  total: amount.nullable(),
  scores: z.array(activityScore).max(40),
  summary: parts.nullable(),
});
const sheetInput = z.strictObject({
  key: text(100),
  courseCode: text(30).nullable(),
  courseName: text().nullable(),
  source: text(240),
  ltpCredits: text(40).nullable(),
  maximum: amount.positive().nullable(),
  summaryMaxima: parts.nullable(),
  statistics: z.strictObject({ highest: amount, lowest: amount, average: amount }).nullable(),
  activities: z.array(z.strictObject({
    group: z.enum(["Assessment", "Assignment"]),
    name: text(),
    maximum: amount.positive(),
    weightPercent: percent.nullable(),
  })).max(40),
  rows: z.array(rowInput).min(1).max(1000),
});
const fileInput = z.strictObject({
  departmentCode: text(20),
  batchName: text(),
  className: text(),
  semesterNumber: z.number().int().min(1).max(8),
  academicYear: text(24),
  sheets: z.array(sheetInput).min(1).max(50),
});
type InputSheet = z.infer<typeof sheetInput>;
export type AssessmentRow = Omit<z.infer<typeof rowInput>, "rosterName"> & { studentId: Types.ObjectId };
export type AssessmentSheet = Omit<InputSheet, "rows"> & {
  classId: Types.ObjectId;
  semesterId: Types.ObjectId;
  className: string;
  term: string;
  rows: AssessmentRow[];
};
export type StudentSheet = Omit<AssessmentSheet, "key" | "statistics">;
type SheetOption = Pick<AssessmentSheet, "className" | "term" | "courseCode" | "courseName"> & { _id: Types.ObjectId };
async function collection() {
  const mongo = await connect();
  return mongo.connection.db!.collection<AssessmentSheet>("assessmentSheets");
}
export async function assessmentSheetsForClasses(
  classIds: Types.ObjectId[],
  semesterId?: string,
  courseCode?: string,
) {
  if (!classIds.length) return [];
  return (await collection())
    .find({
      classId: { $in: classIds },
      ...(semesterId ? { semesterId: new Types.ObjectId(semesterId) } : {}),
      ...(courseCode ? { courseCode } : {}),
    })
    .sort({ semesterId: 1, courseCode: 1 })
    .toArray();
}
export async function assessmentSheetsForScopes(
  scopes: { classId: Types.ObjectId; semesterId: Types.ObjectId }[],
) {
  if (!scopes.length) return [];
  const unique = [...new Map(scopes.map((s) => [`${s.classId}:${s.semesterId}`, s])).values()];
  return (await collection())
    .find({ $or: unique.map((s) => ({ classId: s.classId, semesterId: s.semesterId })) })
    .toArray();
}
const normalized = (name: string) => name.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

function validateScores(sheet: InputSheet) {
  for (const row of sheet.rows) {
    const label = `${sheet.key}, source roll ${row.roll}`;
    check(
      (row.attended === null) === (row.held === null) && (row.attended ?? 0) <= (row.held ?? 0),
      `Invalid attendance count: ${label}`,
    );
    check(!row.absent || (row.attendancePercent === null && row.total === null), `Conflicting Ab entry: ${label}`);
    check(row.total === null || sheet.maximum === null || row.total <= sheet.maximum, `Total exceeds maximum: ${label}`);
    check(row.scores.length === sheet.activities.length, `Activity columns do not match: ${label}`);
    row.scores.forEach((value, index) => {
      check(
        value.score === null || (value.notation === null && value.score <= sheet.activities[index].maximum),
        `Invalid activity ${index + 1}: ${label}`,
      );
    });
    if (row.summary) {
      for (const part of ["attendance", "assessments", "assignments"] as const) {
        const maximum = sheet.summaryMaxima?.[part];
        const score = row.summary[part];
        check(maximum == null || score === null || score <= maximum, `Invalid ${part} subtotal: ${label}`);
      }
    }
  }
}

export async function importAssessmentSheets(input: unknown, apply: boolean) {
  const file = fileInput.parse(input);
  check(new Set(file.sheets.map((s) => s.key)).size === file.sheets.length, "Duplicate sheet key");
  file.sheets.forEach(validateScores);
  const sheets = await collection();
  if (apply) {
    await sheets.createIndex({ classId: 1, semesterId: 1, key: 1 }, { unique: true });
    await sheets.createIndex({ "rows.studentId": 1, semesterId: 1 });
  }
  return transaction(async (session) => {
    const dept = requireValue(
      await Department.findOne({ code: file.departmentCode }).session(session), "Unknown department",
    );
    const batch = requireValue(await Batch.findOne({ name: file.batchName }).session(session), "Unknown batch");
    const cls = requireValue(await Classroom.findOne({
      departmentId: dept._id, batchId: batch._id, name: file.className,
    }).session(session), "Unknown class");
    const term = requireValue(await Semester.findOne({
      batchId: batch._id, semesterNumber: file.semesterNumber, academicYear: file.academicYear,
    }).session(session), "Unknown semester");
    const roster = await User.find({ role: "STUDENT", classId: cls._id, batchId: batch._id, departmentId: dept._id })
      .select("fullName").session(session).lean();
    const byName = Map.groupBy(roster, (u) => normalized(u.fullName));
    const sourceRolls = new Map<number, string>();
    const counts = { rows: 0, newSheets: 0, unchangedSheets: 0 };
    for (const { rows: sourceRows, ...metadata } of file.sheets) {
      const linked = new Set<string>();
      const rows = sourceRows.map(({ rosterName, ...row }) => {
        const label = `${metadata.key}, source roll ${row.roll}`;
        const match = byName.get(normalized(rosterName ?? row.sourceName));
        check(match?.length === 1, `No unique roster match: ${label}`);
        const studentId = match[0]._id;
        const direct = byName.get(normalized(row.sourceName));
        check(
          !rosterName || !direct || (direct.length === 1 && direct[0]._id.equals(studentId)),
          `Alias conflicts with another roster entry: ${label}`,
        );
        const id = String(studentId);
        check(!linked.has(id), `Duplicate student: ${label}`);
        check(!sourceRolls.has(row.roll) || sourceRolls.get(row.roll) === id, `Source roll conflict: ${label}`);
        linked.add(id);
        sourceRolls.set(row.roll, id);
        return { ...row, studentId };
      }).sort((a, b) => a.roll - b.roll);
      const scope = { classId: cls._id, semesterId: term._id };
      const sheet: AssessmentSheet = {
        ...metadata, ...scope, className: cls.name, term: `S${term.semesterNumber} · ${term.academicYear}`, rows,
      };
      const existing = await sheets.findOne({ ...scope, key: sheet.key }, { session, projection: { _id: 0 } });
      counts.rows += rows.length;
      if (existing) {
        check(isDeepStrictEqual(plain(existing), plain(sheet)), `Existing sheet differs: ${sheet.key}`, 409);
        counts.unchangedSheets++;
      } else {
        counts.newSheets++;
        if (apply) {
          const { insertedId } = await sheets.insertOne(sheet, { session });
          await record(
            session, null, "IMPORT_ASSESSMENT_SHEET", "AssessmentSheet", insertedId, null,
            { key: sheet.key, rows: rows.length }, sheet.source,
          );
        }
      }
    }
    return counts;
  });
}

export async function studentAssessmentSheets(actor: Actor) {
  authorize(actor, "STUDENT");
  const studentId = new Types.ObjectId(actor.id);
  // Project the matching row in MongoDB: a student's result never contains the class roster.
  return (await collection()).find<StudentSheet & { _id: Types.ObjectId }>(
    { courseCode: { $type: "string" }, "rows.studentId": studentId },
    { projection: { className: 1, term: 1, classId: 1, semesterId: 1, source: 1, courseCode: 1,
      courseName: 1, ltpCredits: 1, maximum: 1, activities: 1, summaryMaxima: 1,
      rows: { $elemMatch: { studentId } } } },
  ).sort({ semesterId: 1, courseCode: 1 }).toArray();
}

export async function staffAssessmentSheets(actor: Actor, selected?: string) {
  authorize(actor, ["ADMIN", "MANAGER"]);
  const sheets = await collection();
  const options = await sheets.find<SheetOption>(
    {}, { projection: { className: 1, term: 1, courseCode: 1, courseName: 1 } },
  ).sort({ semesterId: -1, className: 1, courseCode: 1 }).toArray();
  const option = selected
    ? options.find((o) => String(o._id) === selected)
    : options.find((o) => o.courseCode) ?? options[0];
  return { options, sheet: option ? await sheets.findOne({ _id: option._id }) : null };
}
