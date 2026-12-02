import { parse } from "csv-parse/sync";
import { z } from "zod";
import { Batch, Classroom, Department, Scheme, Semester, Subject, User } from "@/models";
import { studentInput, subjectInput } from "@/lib/validation";
import { check, Problem } from "@/lib/errors";
import { hashPassword, temporaryPassword } from "@/lib/security";
import { transaction } from "@/lib/db";
import type { Actor } from "@/types/session";
import { insertStudent } from "./accounts";
import { saveCatalog } from "./catalog";
export const studentHeader =
  "fullName,username,rollNumber,registrationNumber,department,batch,class,currentSemester";
export const subjectHeader =
  "name,code,credits,type,department,curriculumSchemeId,assessmentRules,passCriteria";
function parseFile(csv: string, header: string) {
  let rows: string[][];
  try {
    rows = parse(csv, { bom: true, trim: true, skip_empty_lines: true, max_record_size: 24000 });
  } catch {
    throw new Problem(422, "Invalid CSV. Quote fields containing commas or line breaks.");
  }
  check(rows.shift()?.join(",") === header, "Use the columns in the downloadable template, in order");
  check(rows.length > 0 && rows.length <= 100, "Import between 1 and 100 records per file");
  return rows.map((row) => Object.fromEntries(header.split(",").map((k, i) => [k, row[i]])));
}
type Named = { _id: unknown; name: string; code?: string };
function lookup(items: Named[], term: string, label: string) {
  const matches = items.filter((x) =>
    [String(x._id), x.name, x.code].some((s) => s?.toLowerCase() === term?.toLowerCase()),
  );
  check(matches.length === 1, `Unknown or ambiguous ${label}: ${term}`);
  return String(matches[0]._id);
}
export async function importCsv(actor: Actor, resource: "students" | "subjects", input: unknown) {
  const { csv, commit } = z
    .strictObject({ csv: z.string().max(450000), commit: z.boolean().default(false) })
    .parse(input);
  const rows = parseFile(csv, resource === "students" ? studentHeader : subjectHeader);
  const [deps, batches, classes, semesters, schemes] = await Promise.all([
    Department.find({ isActive: true }).lean(),
    Batch.find({ isActive: true }).lean(),
    Classroom.find({ isActive: true }).lean(),
    Semester.find({ status: { $ne: "ARCHIVED" } }).lean(),
    Scheme.find({ isActive: true }).lean(),
  ]);
  const errors: { row: number; message: string }[] = [],
    students: z.infer<typeof studentInput>[] = [],
    subjects: z.infer<typeof subjectInput>[] = [];
  const seen = new Set<string>();
  for (const [index, row] of rows.entries()) {
    try {
      const departmentId = lookup(deps, row.department, "department");
      if (resource === "students") {
        const batchId = lookup(batches, row.batch, "batch");
        const classId = lookup(
          classes.filter((c) => String(c.batchId) === batchId && String(c.departmentId) === departmentId),
          row.class,
          "class",
        );
        const semestersInBatch = semesters.filter(
          (s) =>
            String(s.batchId) === batchId &&
            [String(s._id), `S${s.semesterNumber}`, String(s.semesterNumber)].includes(row.currentSemester),
        );
        check(semestersInBatch.length === 1, "Unknown or ambiguous semester; use a semester ID");
        const v = studentInput.parse({
          fullName: row.fullName,
          username: row.username,
          rollNumber: row.rollNumber,
          registrationNumber: row.registrationNumber,
          departmentId,
          batchId,
          classId,
          currentSemesterId: String(semestersInBatch[0]._id),
        });
        const keys = [`u:${v.username}`, ...(v.registrationNumber ? [`r:${v.registrationNumber}`] : [])];
        check(
          !keys.some((k) => seen.has(k)) &&
            !(await User.exists({
              $or: [
                { username: v.username },
                ...(v.registrationNumber ? [{ registrationNumber: v.registrationNumber }] : []),
              ],
            })),
          "Duplicate username or registration number",
        );
        keys.forEach((k) => seen.add(k));
        students.push(v);
      } else {
        const curriculumSchemeId = lookup(schemes, row.curriculumSchemeId, "scheme");
        const v = subjectInput.parse({
          name: row.name,
          code: row.code,
          credits: Number(row.credits),
          type: row.type,
          departmentId,
          curriculumSchemeId,
          assessmentRules: JSON.parse(row.assessmentRules),
          passCriteria: row.passCriteria ? JSON.parse(row.passCriteria) : null,
        });
        const key = `${v.code}:${departmentId}:${curriculumSchemeId}`;
        check(
          !seen.has(key) && !(await Subject.exists({ code: v.code, departmentId, curriculumSchemeId })),
          "Duplicate subject code",
        );
        seen.add(key);
        subjects.push(v);
      }
    } catch (error) {
      errors.push({
        row: index + 2,
        message:
          error instanceof z.ZodError
            ? error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")
            : error instanceof Problem
              ? error.message
              : "Invalid CSV field or JSON",
      });
    }
  }
  if (!commit) return { preview: rows, errors, valid: rows.length - errors.length };
  check(!errors.length, "Resolve import preview errors first");
  const credentials = students.map((s) => ({ username: s.username, temporaryPassword: temporaryPassword() }));
  const hashes: string[] = [];
  for (const credential of credentials) hashes.push(await hashPassword(credential.temporaryPassword));
  await transaction(async (session) => {
    for (const [i, v] of students.entries()) await insertStudent(actor, v, hashes[i], session);
    for (const v of subjects) await saveCatalog(actor, "subjects", v, undefined, session);
  });
  return { created: rows.length, credentials };
}
