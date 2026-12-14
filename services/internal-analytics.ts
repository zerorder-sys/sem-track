import { Types } from "mongoose";
import { Batch, Classroom, Subject } from "@/models";
import { summarizeInternal } from "@/lib/internal-marks";
import type { InternalCourse } from "@/types/academic";
import type { Actor } from "@/types/session";
import {
  assessmentSheetsForClasses,
  assessmentSheetsForScopes,
  studentAssessmentSheets,
  type AssessmentSheet,
  type AssessmentRow,
  type StudentSheet,
} from "./assessment-sheets";

type Sheet = AssessmentSheet & { _id: Types.ObjectId };
type IdentifiedSheet = Sheet & { courseCode: string };
type StudentSheetWithId = StudentSheet & { _id: Types.ObjectId };
type IdentifiedStudentSheet = StudentSheetWithId & { courseCode: string };
type SheetFields = Pick<
  StudentSheet,
  "courseCode" | "courseName" | "ltpCredits" | "semesterId" | "term"
>;

type CourseIdentity = {
  code: string;
  name: string;
  credits: number | null;
  semesterId: string;
  term: string;
};

/**
 * Resolve the subject catalogue entry for each sheet. The sheet itself may not
 * carry credits, and the same course code can exist under another department
 * or scheme, so match through the class's department and batch scheme.
 */
async function subjectLookup(sheets: Pick<StudentSheet, "classId" | "semesterId" | "courseCode">[]) {
  const classIds = [...new Set(sheets.map((sheet) => String(sheet.classId)))].map(
    (value) => new Types.ObjectId(value),
  );
  const classes = await Classroom.find({ _id: { $in: classIds } })
    .select("departmentId batchId")
    .lean();
  const batchIds = [...new Set(classes.map((cls) => String(cls.batchId)))].map(
    (value) => new Types.ObjectId(value),
  );
  const batches = await Batch.find({ _id: { $in: batchIds } })
    .select("curriculumSchemeId")
    .lean();
  const departmentIds = [...new Set(classes.map((cls) => String(cls.departmentId)))].map(
    (value) => new Types.ObjectId(value),
  );
  const schemeIds = [...new Set(batches.map((batch) => String(batch.curriculumSchemeId)))].map(
    (value) => new Types.ObjectId(value),
  );
  const codes = [...new Set(sheets.map((sheet) => sheet.courseCode).filter((code): code is string => !!code))];
  const subjects =
    codes.length && departmentIds.length && schemeIds.length
      ? await Subject.find({
          code: { $in: codes },
          departmentId: { $in: departmentIds },
          curriculumSchemeId: { $in: schemeIds },
        })
          .select("code name credits departmentId curriculumSchemeId")
          .lean()
      : [];
  const classById = new Map(classes.map((cls) => [String(cls._id), cls]));
  const batchById = new Map(batches.map((batch) => [String(batch._id), batch]));
  const subjectByKey = new Map(
    subjects.map((subject) => [
      `${String(subject.departmentId)}:${String(subject.curriculumSchemeId)}:${subject.code}`,
      subject,
    ]),
  );
  return (sheet: Pick<StudentSheet, "classId" | "courseCode">) => {
    const cls = classById.get(String(sheet.classId));
    const batch = cls ? batchById.get(String(cls.batchId)) : null;
    return (
      subjectByKey.get(
        `${String(cls?.departmentId)}:${String(batch?.curriculumSchemeId)}:${sheet.courseCode}`,
      ) ?? null
    );
  };
}

function identity(sheet: SheetFields, subject: { name: string; credits: number } | null): CourseIdentity {
  return {
    code: sheet.courseCode ?? "",
    name: sheet.courseName ?? subject?.name ?? "Unidentified course",
    credits: subject?.credits ?? null,
    semesterId: String(sheet.semesterId),
    term: sheet.term,
  };
}

export function blankInternalCourse(course: CourseIdentity): InternalCourse {
  return {
    semesterId: course.semesterId,
    term: course.term,
    courseCode: course.code,
    courseName: course.name,
    credits: course.credits,
    ltpCredits: null,
    internalMaximum: 40,
    inferredMaximum: false,
    internal: null,
    internal1: null,
    internal1Maximum: null,
    internal2: null,
    internal2Maximum: null,
    attendancePercent: null,
    attended: null,
    held: null,
    source: null,
    students: 0,
    classAverage: null,
    classAttendance: null,
    highest: null,
    lowest: null,
    semesterStatus: "PENDING",
    semesterMarks: null,
    semesterMaximum: null,
  };
}

export async function studentInternalCourses(actor: Actor): Promise<InternalCourse[]> {
  const sheets = await studentAssessmentSheets(actor);
  const identified = sheets.filter(
    (sheet): sheet is IdentifiedStudentSheet => !!sheet.courseCode,
  );
  if (!identified.length) return [];
  // The class aggregate is computed on the server; only the summary leaves the
  // API. Small classes do not receive an anonymous comparison.
  const allSheets = await assessmentSheetsForScopes(
    identified.map((sheet) => ({ classId: sheet.classId, semesterId: sheet.semesterId })),
  );
  const allByKey = new Map(
    allSheets.map((sheet) => [`${sheet.classId}:${sheet.semesterId}:${sheet.courseCode}`, sheet]),
  );
  const subjectFor = await subjectLookup(identified);
  return identified
    .map((sheet): InternalCourse | null => {
      const subject = subjectFor(sheet);
      const row = sheet.rows[0];
      if (!row) return null;
      const classSheet = allByKey.get(
        `${sheet.classId}:${sheet.semesterId}:${sheet.courseCode}`,
      );
      const classRows: AssessmentRow[] = classSheet?.rows ?? [row];
      const own = summarizeInternal(sheet, [row]);
      const aggregate = summarizeInternal(sheet, classRows);
      const compare = classRows.length >= 5;
      const base = identity(sheet, subject);
      return {
        ...blankInternalCourse(base),
        ltpCredits: sheet.ltpCredits,
        internalMaximum: own.maximum,
        inferredMaximum: own.inferredMaximum,
        internal: own.internal,
        internal1: own.internal1,
        internal1Maximum: own.internal1Maximum,
        internal2: own.internal2,
        internal2Maximum: own.internal2Maximum,
        attendancePercent: own.attendancePercent,
        attended: own.attended,
        held: own.held,
        source: sheet.source,
        students: compare ? aggregate.students : 0,
        classAverage: compare ? aggregate.internal : null,
        classAttendance: compare ? aggregate.attendancePercent : null,
      };
    })
    .filter((course): course is InternalCourse => course !== null)
    .sort((a, b) => a.courseCode.localeCompare(b.courseCode));
}

export async function staffInternalCourses(
  classIds: Types.ObjectId[],
  semesterId?: string,
  options: { subjectCode?: string; studentId?: string } = {},
): Promise<InternalCourse[]> {
  const sheets = await assessmentSheetsForClasses(
    classIds,
    semesterId,
    options.subjectCode,
  );
  const identified = sheets.filter((sheet): sheet is IdentifiedSheet => !!sheet.courseCode);
  if (!identified.length) return [];
  const subjectFor = await subjectLookup(identified);
  return identified
    .map((sheet): InternalCourse | null => {
      const rows = options.studentId
        ? sheet.rows.filter((row) => String(row.studentId) === options.studentId)
        : sheet.rows;
      if (!rows.length) return null;
      const summary = summarizeInternal(sheet, rows);
      const subject = subjectFor(sheet);
      const base = identity(sheet, subject);
      return {
        ...blankInternalCourse(base),
        ltpCredits: sheet.ltpCredits,
        internalMaximum: summary.maximum,
        inferredMaximum: summary.inferredMaximum,
        internal: summary.internal,
        internal1: summary.internal1,
        internal1Maximum: summary.internal1Maximum,
        internal2: summary.internal2,
        internal2Maximum: summary.internal2Maximum,
        attendancePercent: summary.attendancePercent,
        attended: summary.attended,
        held: summary.held,
        source: sheet.source,
        students: summary.students,
        highest: summary.highest,
        lowest: summary.lowest,
      };
    })
    .filter((course): course is InternalCourse => course !== null)
    .sort((a, b) => a.courseCode.localeCompare(b.courseCode));
}
