import { readFile } from "node:fs/promises";
import { parse } from "csv-parse/sync";
import { z } from "zod";
import { Batch, Classroom, Department, Scheme, Semester, Settings, User } from "@/models";
import { exampleScheme } from "@/lib/example-scheme";
import { id, text, username } from "@/lib/validation";
import { hashPassword, temporaryPassword } from "@/lib/security";
import { check } from "@/lib/errors";
import { transaction } from "@/lib/db";
import type { Actor } from "@/types/session";
import { enrollStudent } from "./enrollment";
import { record } from "./audit";

// The deployment operator opts into provisioning by mounting a private roster.
export async function provisionCohort({ individualPasswords = false }: { individualPasswords?: boolean } = {}) {
  if (!process.env.AUTHORIZED_COHORT_FILE || (await Settings.exists({ key: "cohort:2026:installed" })))
    return;
  const raw = await readFile(process.env.AUTHORIZED_COHORT_FILE, "utf8");
  const rows: string[][] = parse(raw, {
    bom: true,
    skip_empty_lines: true,
    trim: true,
    max_record_size: 1024,
  });
  check(rows.shift()?.join(",") === "fullName,username,rollNumber", "Invalid cohort header");
  const students = z
    .array(z.tuple([text(), username, text(30)]))
    .min(1)
    .max(100)
    .parse(rows);
  const credentials = students.map(([fullName, name]) => ({
    fullName,
    username: name,
    temporaryPassword: individualPasswords ? temporaryPassword() : process.env.COHORT_INITIAL_PASSWORD || "",
  }));
  const hashes: string[] = [];
  for (const credential of credentials) {
    check(credential.username.includes("@"), "Use college email usernames");
    hashes.push(await hashPassword(credential.temporaryPassword));
  }
  return transaction(async (session) => {
    if (await Settings.exists({ key: "cohort:2026:installed" }).session(session)) return;
    const admin = await User.findOne({ role: "ADMIN" }).session(session).orFail();
    const scheme = await Scheme.findOneAndUpdate(
      { name: "2026 intake · awaiting curriculum verification", version: 1 },
      { $setOnInsert: { ...exampleScheme, name: "2026 intake · awaiting curriculum verification" } },
      { session, upsert: true, new: true },
    );
    const dept = await Department.findOneAndUpdate(
      { code: "CSE-CS" },
      { $setOnInsert: { name: "Computer Science and Engineering (Cyber Security)" } },
      { session, upsert: true, new: true },
    );
    const batch = await Batch.findOneAndUpdate(
      { name: "2026–2030" },
      { $setOnInsert: { admissionYear: 2026, graduationYear: 2030, curriculumSchemeId: scheme._id } },
      { session, upsert: true, new: true },
    );
    const semesters = [];
    for (let semesterNumber = 1; semesterNumber <= 8; semesterNumber++) {
      const year = batch.admissionYear + Math.floor((semesterNumber - 1) / 2);
      semesters.push(
        await Semester.findOneAndUpdate(
          { batchId: batch._id, semesterNumber, academicYear: `${year}–${String(year + 1).slice(-2)}` },
          {
            $setOnInsert: {
              curriculumSchemeId: batch.curriculumSchemeId,
              status: semesterNumber === 1 ? "ACTIVE" : "PLANNED",
            },
          },
          { session, upsert: true, new: true },
        ),
      );
    }
    const sem = semesters[0];
    const cls = await Classroom.findOneAndUpdate(
      { name: "Cyber Security", departmentId: dept._id, batchId: batch._id },
      { $setOnInsert: { currentSemesterId: sem._id } },
      { session, upsert: true, new: true },
    );
    for (const [i, [fullName, name, rollNumber]] of students.entries()) {
      // A collision aborts the entire first import; no existing account is reset or reassigned.
      const [user] = await User.create(
        [
          {
            fullName,
            username: name,
            rollNumber,
            classId: cls._id,
            batchId: batch._id,
            departmentId: dept._id,
            currentSemesterId: sem._id,
            role: "STUDENT",
            passwordHash: hashes[i],
            sharedCredential: !individualPasswords,
            mustChangePassword: individualPasswords,
            canSkipPasswordChange: individualPasswords,
            suggestPasswordChange: !individualPasswords,
          },
        ],
        { session },
      );
      await enrollStudent(user._id, cls._id, sem._id, session);
    }
    await Settings.create(
      [{ key: "cohort:2026:installed", institutionName: "Cohort initialized", appName: "SemTrack" }],
      { session },
    );
    await record(session, { id: String(admin._id) }, "PROVISION_COHORT", "Class", cls._id, null, {
      count: students.length,
    });
    return { created: students.length, credentials: individualPasswords ? credentials : [] };
  });
}
export async function issueCodes(actor: Actor, input: unknown) {
  const { classId } = z.strictObject({ classId: id }).parse(input);
  const users = await User.find({
    classId,
    role: "STUDENT",
    sharedCredential: true,
    isActive: true,
    accessCodeIssued: false,
  })
    .select("username")
    .lean();
  const credentials: {
    id: (typeof users)[number]["_id"];
    username: string;
    accessCode: string;
    hash: string;
  }[] = [];
  for (const u of users) {
    const code = temporaryPassword(),
      hash = await hashPassword(code);
    credentials.push({ id: u._id, username: u.username, accessCode: code, hash });
  }
  return transaction(async (session) => {
    const issued = [];
    for (const c of credentials) {
      const saved = await User.updateOne(
        { _id: c.id, classId, sharedCredential: true, accessCodeIssued: false },
        { accessCodeHash: c.hash, accessCodeIssued: true },
        { session },
      );
      if (saved.modifiedCount) issued.push({ username: c.username, accessCode: c.accessCode });
    }
    await record(session, actor, "ISSUE_ACCESS_CODES", "Class", classId, null, { count: issued.length });
    return { credentials: issued };
  });
}
