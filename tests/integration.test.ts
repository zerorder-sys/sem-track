import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { randomBytes } from "node:crypto";
import mongoose from "mongoose";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import { bootstrap } from "@/services/bootstrap";
import { connect } from "@/lib/db";
import { authenticate, temporaryPassword } from "@/lib/security";
import { consumeLoginCaptcha, createLoginCaptcha } from "@/lib/captcha";
import { liveActor } from "@/lib/auth";
import { authorize } from "@/lib/permissions";
import { exampleAssessment, exampleScheme } from "@/lib/example-scheme";
import {
  accountAction,
  changePassword,
  createStudent,
  editStudent,
  skipPasswordChange,
} from "@/services/accounts";
import { assign, promote, saveCatalog } from "@/services/catalog";
import { importCsv, studentHeader } from "@/services/imports";
import {
  enterAdministrativeMark,
  resolveCorrection,
  requestCorrection,
  reviewMark,
  saveMarks,
} from "@/services/marks";
import { anonymousComparison, ledger, pagedMarks } from "@/services/ledger";
import { exportReport } from "@/services/reports";
import { notices, markRead } from "@/services/notices";
import { AuditLog, Correction, Enrollment, Examination, Mark, Offering, Result, User } from "@/models";
import { cgpa, backlogList } from "@/lib/summary";
import type { Actor } from "@/types/session";
import type { Filters } from "@/lib/validation";
import { provisionCohort, issueCodes } from "@/services/cohort";
import { seedDemo } from "@/services/demo";
import { createStaff, editStaff, staffAction } from "@/services/staff";
import { importAssessmentSheets, staffAssessmentSheets, studentAssessmentSheets } from "@/services/assessment-sheets";
import { staffInternalCourses, studentInternalCourses } from "@/services/internal-analytics";
import { assessmentFixture } from "./assessment-fixture";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
let mongo: MongoMemoryReplSet,
  admin: Actor,
  student: Actor,
  other: Actor,
  keys: { departmentId: string; batchId: string; currentSemesterId: string; classId: string },
  subject: string,
  scheme: string;
const secret = temporaryPassword(),
  personal = temporaryPassword(),
  f: Filters = { page: 1, limit: 25 };
const input = (username: string) => ({
  ...keys,
  fullName: "Synthetic Learner",
  username,
  rollNumber: username.slice(-3),
});
const ids = (v: unknown) => String((v as { _id: unknown })._id);
beforeAll(async () => {
  mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 }, binary: { version: "8.0.16" } });
  Object.assign(process.env, {
    MONGODB_URI: mongo.getUri("semtrack_test"),
    AUTH_SECRET: randomBytes(32).toString("hex"),
    AUTH_TRUST_HOST: "true",
    ADMIN_USERNAME: "test.admin",
    ADMIN_INITIAL_PASSWORD: secret,
    NEXTAUTH_URL: "http://localhost:3000",
  });
  await bootstrap();
  const a = await User.findOne({ role: "ADMIN" }).orFail();
  admin = (await liveActor(String(a._id), a.sessionVersion))!;
});
afterAll(async () => {
  await mongoose.disconnect();
  await mongo?.stop();
});
describe.sequential("replica-set workflows", () => {
  it("generates spreadsheet-safe temporary passwords", () => {
    for (let i = 0; i < 100; i++) {
      const value = temporaryPassword();
      expect(value).toHaveLength(24);
      expect(value).toMatch(/^[A-Za-z0-9]/);
    }
  });
  it("bootstraps only once and never overwrites the existing password", async () => {
    delete process.env.ADMIN_INITIAL_PASSWORD;
    await User.updateOne({ _id: admin.id }, { $unset: { canSkipPasswordChange: 1 } });
    expect(await bootstrap()).toBe(false);
    admin = (await liveActor(admin.id, admin.sessionVersion))!;
    expect(admin.canSkipPasswordChange).toBe(true);
    expect(await User.countDocuments({ role: "ADMIN" })).toBe(1);
    expect(await authenticate("Test.Admin", secret, "unit")).toMatchObject({ id: admin.id });
    expect(await authenticate("test.admin", "incorrect", "unit")).toBeNull();
    expect(() => authorize(admin, "ADMIN")).toThrow("Change");
    await skipPasswordChange(admin);
    admin = (await liveActor(admin.id, admin.sessionVersion))!;
    expect(() => authorize(admin, "ADMIN")).not.toThrow();
    expect(admin).toMatchObject({ mustChangePassword: false, canSkipPasswordChange: false });
    expect(await authenticate("test.admin", secret, "unit")).toMatchObject({ id: admin.id });
    await bootstrap();
    await expect(skipPasswordChange(admin)).rejects.toMatchObject({ status: 403 });
    await changePassword(admin, secret, personal);
    expect(await liveActor(admin.id, admin.sessionVersion)).toBeUndefined();
    admin = (await liveActor(admin.id, admin.sessionVersion + 1))!;
  });
  it("adds manager accounts while keeping staff management administrator-only", async () => {
    const pass = temporaryPassword();
    const created = await createStaff(admin, {
      fullName: "Synthetic Manager",
      username: "manager.one",
      role: "MANAGER",
      initialPassword: pass,
    });
    expect(created.temporaryPassword).toBeUndefined();
    const auth = await authenticate("manager.one", pass, "unit");
    const manager = (await liveActor(auth!.id, auth!.sessionVersion))!;
    expect(manager.role).toBe("MANAGER");
    await skipPasswordChange(manager);
    const activeManager = (await liveActor(manager.id, manager.sessionVersion))!;
    expect(() => authorize(activeManager, ["ADMIN", "MANAGER"])).not.toThrow();
    expect(() => authorize(activeManager, "ADMIN")).toThrow("Access denied");
    await expect(
      createStaff(activeManager, {
        fullName: "Escalation Attempt",
        username: "manager.two",
        role: "ADMIN",
      }),
    ).rejects.toMatchObject({ status: 403 });
    await expect(
      staffAction(activeManager, admin.id, "reset-password", {}),
    ).rejects.toMatchObject({
      status: 403,
    });
    await expect(editStaff(admin, admin.id, { role: "MANAGER" })).rejects.toThrow(
      "own administrator",
    );
    await expect(staffAction(admin, admin.id, "archive", {})).rejects.toThrow("own account");
    const archived = await editStaff(admin, manager.id, { isActive: false });
    expect(archived).toMatchObject({ role: "MANAGER", isActive: false });
    expect(await liveActor(manager.id, manager.sessionVersion)).toBeUndefined();
    const generated = await createStaff(admin, {
      fullName: "Synthetic Manager Two",
      username: "manager.two",
      role: "MANAGER",
    });
    expect(generated.temporaryPassword).toBeTruthy();
    const reset = await staffAction(admin, generated._id, "reset-password", {});
    expect(reset.temporaryPassword).toBeTruthy();
    const resetAuth = await authenticate("manager.two", reset.temporaryPassword!, "unit");
    const resetActor = (await liveActor(resetAuth!.id, resetAuth!.sessionVersion))!;
    expect(resetActor).toMatchObject({ mustChangePassword: true, canSkipPasswordChange: false });
  });
  it("consumes CAPTCHA challenges once, including wrong answers and concurrent requests", async () => {
    const first = createLoginCaptcha();
    const answer = String(first.challenge.match(/\d+/g)!.map(Number).reduce((a, b) => a + b));
    const attempts = await Promise.all([
      consumeLoginCaptcha(first.token, answer),
      consumeLoginCaptcha(first.token, answer),
    ]);
    expect(attempts.filter(Boolean)).toHaveLength(1);
    expect(await consumeLoginCaptcha(first.token, answer)).toBe(false);
    const second = createLoginCaptcha();
    const nextAnswer = String(second.challenge.match(/\d+/g)!.map(Number).reduce((a, b) => a + b));
    expect(await consumeLoginCaptcha(second.token, "999")).toBe(false);
    expect(await consumeLoginCaptcha(second.token, nextAnswer)).toBe(false);
  });
  it("creates department, curriculum, semester, class, subject and three exam definitions", async () => {
    const dept = ids(await saveCatalog(admin, "departments", { name: "Synthetic department", code: "TST" }));
    scheme = ids(await saveCatalog(admin, "schemes", exampleScheme));
    const batch = ids(
      await saveCatalog(admin, "batches", {
        name: "Synthetic batch",
        admissionYear: 2026,
        graduationYear: 2030,
        curriculumSchemeId: scheme,
      }),
    );
    const term = ids(
      await saveCatalog(admin, "semesters", {
        semesterNumber: 1,
        academicYear: "2026–27",
        batchId: batch,
        curriculumSchemeId: scheme,
      }),
    );
    const cls = ids(
      await saveCatalog(admin, "classes", {
        name: "Test class",
        batchId: batch,
        departmentId: dept,
        currentSemesterId: term,
      }),
    );
    subject = ids(
      await saveCatalog(admin, "subjects", {
        name: "Synthetic mathematics",
        code: "T101",
        type: "THEORY",
        credits: 3,
        departmentId: dept,
        curriculumSchemeId: scheme,
        assessmentRules: exampleAssessment,
      }),
    );
    keys = { departmentId: dept, batchId: batch, classId: cls, currentSemesterId: term };
    await assign(admin, { classId: cls, semesterId: term, subjectId: subject });
    expect(await Examination.countDocuments()).toBe(3);
  });
  it("creates unique students, rejects duplicates, supports immediate password changes and enforces role access", async () => {
    const first = await createStudent(admin, input("student.one"));
    const auth = await authenticate("STUDENT.ONE", first.temporaryPassword, "unit");
    expect(auth).toBeTruthy();
    const a = (await liveActor(first._id, auth!.sessionVersion))!;
    expect(a.canSkipPasswordChange).toBe(true);
    await changePassword(a, first.temporaryPassword!, personal);
    student = (await liveActor(first._id, a.sessionVersion + 1))!;
    expect(student.canSkipPasswordChange).toBe(false);
    expect(() => authorize(student, "ADMIN")).toThrow("Access denied");
    await expect(createStudent(admin, input("Student.One"))).rejects.toMatchObject({ code: 11000 });
    const second = await createStudent(admin, input("student.two"));
    other = (await liveActor(second._id, 1))!;
    expect(await Enrollment.countDocuments({ studentId: first._id })).toBe(1);
  });
  it("persists student first-login skipping but rejects skipping after a reset, including stale actors", async () => {
    const created = await createStudent(admin, input("skip.learner"));
    const first = (await liveActor(created._id, 1))!;
    expect(() => authorize(first, "STUDENT")).toThrow("Change");
    await skipPasswordChange(first);
    const login = await authenticate(created.username, created.temporaryPassword, "unit");
    const skipped = (await liveActor(login!.id, login!.sessionVersion))!;
    expect(skipped).toMatchObject({
      mustChangePassword: false,
      canSkipPasswordChange: false,
      sessionVersion: first.sessionVersion,
    });
    expect(() => authorize(skipped, "STUDENT")).not.toThrow();
    expect(await AuditLog.countDocuments({ entityId: first.id, action: "SKIP_PASSWORD_CHANGE" })).toBe(1);
    const reset = await accountAction(admin, first.id, "reset-password", {});
    expect(await liveActor(first.id, first.sessionVersion)).toBeUndefined();
    await expect(skipPasswordChange(first)).rejects.toMatchObject({ status: 403 });
    const resetLogin = await authenticate(created.username, reset.temporaryPassword, "unit");
    const required = (await liveActor(resetLogin!.id, resetLogin!.sessionVersion))!;
    expect(required).toMatchObject({ mustChangePassword: true, canSkipPasswordChange: false });
    await expect(skipPasswordChange({ ...required, canSkipPasswordChange: true })).rejects.toMatchObject({
      status: 403,
    });
    expect(() => authorize(required, "STUDENT")).toThrow("Change");
    await changePassword(required, reset.temporaryPassword!, personal);
    expect((await liveActor(required.id, required.sessionVersion + 1))?.mustChangePassword).toBe(false);
  });
  it("previews CSV rows, detects duplicates and commits validated rows atomically", async () => {
    const csv =
      studentHeader +
      "\nFictional Third,import.three,003,REG-3,Synthetic department,Synthetic batch,Test class,S1";
    expect(await importCsv(admin, "students", { csv })).toMatchObject({ valid: 1, errors: [] });
    expect(await User.countDocuments({ username: "import.three" })).toBe(0);
    expect(await importCsv(admin, "students", { csv, commit: true })).toMatchObject({ created: 1 });
    expect(await importCsv(admin, "students", { csv })).toMatchObject({ valid: 0 });
    await expect(importCsv(admin, "students", { csv, commit: true })).rejects.toThrow("Resolve");
  });
  it("imports printed sheets atomically, binds rows by name, and preserves them on retry", async () => {
    const setup = {
      departmentCode: "TST", batchName: "Synthetic batch", className: "Test class",
      semesterNumber: 1, academicYear: "2026–27",
    };
    const coded = assessmentFixture("Fictional Third");
    const ambiguous = { ...assessmentFixture("Synthetic Learner"), key: "ambiguous" };
    await expect(importAssessmentSheets({ ...setup, sheets: [coded, ambiguous] }, true))
      .rejects.toThrow("No unique roster match");
    expect((await staffAssessmentSheets(admin)).options).toHaveLength(0);
    const pending = { ...coded, key: "unidentified", courseCode: null, courseName: null, maximum: null };
    const file = { ...setup, sheets: [coded, pending] };
    expect(await importAssessmentSheets(file, false)).toMatchObject({ newSheets: 2, rows: 2 });
    expect((await staffAssessmentSheets(admin)).options).toHaveLength(0);
    expect(await importAssessmentSheets(file, true)).toMatchObject({ newSheets: 2 });
    expect(await importAssessmentSheets(file, true)).toMatchObject({ newSheets: 0, unchangedSheets: 2 });
    expect(await AuditLog.countDocuments({ action: "IMPORT_ASSESSMENT_SHEET" })).toBe(2);
    coded.rows[0].total = 13;
    await expect(importAssessmentSheets(file, true)).rejects.toThrow("Existing sheet differs");
    const stored = await staffAssessmentSheets(admin);
    expect(stored.sheet?.rows[0].total).toBe(12.5);
    const user = await User.findOne({ username: "import.three" }).orFail();
    const owner = (await liveActor(String(user._id), user.sessionVersion))!;
    await skipPasswordChange(owner);
    const active = (await liveActor(owner.id, owner.sessionVersion))!;
    const own = await studentAssessmentSheets(active);
    expect(own).toHaveLength(1);
    expect(own[0].rows[0]).toMatchObject({ studentId: user._id, roll: 9, total: 12.5 });
    expect(await studentAssessmentSheets(student)).toEqual([]);
    await expect(staffAssessmentSheets(active)).rejects.toMatchObject({ status: 403 });
  });
  it("derives internal and attendance analytics from imported sheets", async () => {
    const user = await User.findOne({ username: "import.three" }).orFail();
    const owner = (await liveActor(String(user._id), user.sessionVersion))!;
    const internals = await studentInternalCourses(owner);
    expect(internals).toHaveLength(1);
    expect(internals[0]).toMatchObject({
      courseCode: "FIX201",
      credits: null,
      internal: 12.5,
      internalMaximum: 40,
      inferredMaximum: false,
      internal1: null,
      internal2: null,
      attendancePercent: 87.5,
      attended: 7,
      held: 8,
      students: 0,
      semesterStatus: "PENDING",
    });
    const staff = await staffInternalCourses(
      [new mongoose.Types.ObjectId(keys.classId)],
      keys.currentSemesterId,
      { subjectCode: "FIX201" },
    );
    expect(staff).toHaveLength(1);
    expect(staff[0]).toMatchObject({
      courseCode: "FIX201",
      internal: 12.5,
      attendancePercent: 87.5,
      students: 1,
      highest: 12.5,
      lowest: 12.5,
      semesterStatus: "PENDING",
    });
  });
  it("uses null for a blank draft and rejects invalid, stale and cross-account writes", async () => {
    const exam = await Examination.findOne({ examinationType: "SERIES_1" }).orFail();
    const v = {
      examinationId: String(exam._id),
      marksObtained: null,
      attendanceStatus: "PRESENT",
      version: 0,
    };
    await saveMarks(student, v);
    const m = await Mark.findOne({ studentId: student.id, examinationId: exam._id }).orFail();
    expect(m.marksObtained).toBeNull();
    await expect(saveMarks(student, v)).rejects.toThrow("changed");
    for (const marksObtained of [-1, 51, 0.5])
      await expect(saveMarks(student, { ...v, version: 1, marksObtained })).rejects.toThrow();
    await expect(saveMarks(student, { ...v, version: 1, submit: true })).rejects.toThrow("Enter marks");
    await expect(ledger(student, { ...f, studentId: other.id })).rejects.toThrow("Access denied");
    await expect(saveMarks(student, { ...v, version: 1 }, false, other.id)).rejects.toThrow("not found");
  });
  it("locks examinations, submits individual and bulk scores, verifies and audits corrections", async () => {
    const s1 = await Examination.findOne({ examinationType: "SERIES_1" }).orFail();
    const v = {
      examinationId: String(s1._id),
      marksObtained: 30,
      attendanceStatus: "PRESENT",
      version: 1,
      submit: true,
    };
    await saveCatalog(admin, "examinations", { isLocked: true }, String(s1._id));
    await expect(saveMarks(student, v)).rejects.toThrow("closed");
    await saveCatalog(admin, "examinations", { isLocked: false }, String(s1._id));
    await saveMarks(student, v);
    const mark = await Mark.findOne({ examinationId: s1._id, studentId: student.id }).orFail();
    await reviewMark(admin, String(mark._id), { action: "VERIFY", version: 2 });
    await expect(saveMarks(student, { ...v, version: 3 })).rejects.toThrow("correction");
    const req = await requestCorrection(student, {
      markId: String(mark._id),
      requestedMarks: 35,
      reason: "Corrected from the marked paper",
    });
    await resolveCorrection(admin, String(req._id), { approve: true, reason: "Checked the paper" });
    expect(await Correction.findById(req._id)).toMatchObject({ status: "APPROVED" });
    expect(await Mark.findById(mark._id)).toMatchObject({ marksObtained: 35, submissionStatus: "SUBMITTED" });
    const rest = await Examination.find({ _id: { $ne: s1._id } });
    await saveMarks(
      student,
      {
        items: rest.map((e) => ({
          examinationId: String(e._id),
          marksObtained: e.examinationType === "ESE" ? 0 : 40,
          attendanceStatus: "PRESENT",
          version: 0,
        })),
      },
      true,
    );
    expect(await Result.findOne({ studentId: student.id, attemptNumber: 1 })).toMatchObject({
      resultStatus: "FAIL",
      externalMarks: 0,
    });
  });
  it("rolls back failed bulk submissions, applies deadline restrictions and detects concurrent saves", async () => {
    const temp = await createStudent(admin, input("atomic.learner"));
    const a = (await liveActor(temp._id, 1))!;
    await changePassword(a, temp.temporaryPassword!, personal);
    const owner = (await liveActor(a.id, 2))!;
    const exams = await Examination.find({ attemptNumber: 1 }).sort("createdAt");
    const drafts = exams.slice(0, 2).map((e) => ({
      examinationId: String(e._id),
      marksObtained: 10,
      attendanceStatus: "PRESENT",
      version: 0,
    }));
    await expect(
      saveMarks(owner, { items: [drafts[0], { ...drafts[1], marksObtained: 9999 }] }, true),
    ).rejects.toThrow("between");
    expect(await Mark.countDocuments({ studentId: owner.id })).toBe(0);
    const saves = await Promise.allSettled([saveMarks(owner, drafts[0]), saveMarks(owner, drafts[0])]);
    expect(saves.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(await Mark.countDocuments({ studentId: owner.id })).toBe(1);
    const ownMark = await Mark.findOne({ studentId: owner.id }).orFail();
    await expect(
      saveMarks(student, { ...drafts[0], version: 4 }, false, String(ownMark._id)),
    ).rejects.toThrow("not found");
    await saveCatalog(
      admin,
      "examinations",
      { deadline: new Date(Date.now() - 60000).toISOString() },
      drafts[1].examinationId,
    );
    await expect(saveMarks(owner, drafts[1])).rejects.toThrow("closed");
    await saveCatalog(admin, "examinations", { deadline: null }, drafts[1].examinationId);
    await enterAdministrativeMark(admin, {
      examinationId: drafts[1].examinationId,
      marksObtained: 10,
      attendanceStatus: "PRESENT",
      enrollmentId: String(ownMark.enrollmentId),
      reason: "Signed source sheet",
    });
    const added = await Mark.findOne({
      studentId: owner.id,
      examinationId: drafts[1].examinationId,
    }).orFail();
    expect(added.submissionStatus).toBe("SUBMITTED");
  });
  it("keeps original attempts, carries internals and clears a backlog after a supplementary exam", async () => {
    const exam = await saveCatalog(admin, "examinations", {
      ...exampleAssessment.assessments[2],
      subjectId: subject,
      classId: keys.classId,
      semesterId: keys.currentSemesterId,
      attemptNumber: 2,
    });
    await saveMarks(student, {
      examinationId: ids(exam),
      marksObtained: 95,
      attendanceStatus: "PRESENT",
      version: 0,
      submit: true,
    });
    const data = await ledger(student, f);
    expect(data.courses[0].results).toHaveLength(2);
    expect(backlogList(data.courses)[0]).toMatchObject({ status: "CLEARED" });
    expect(cgpa(data.courses)).toBe(9);
    expect((await pagedMarks(student, { ...f, limit: 2 })).items).toHaveLength(2);
    expect((await anonymousComparison(data.courses)).size).toBe(0);
  });
  it("filters announcement visibility and persists read receipts", async () => {
    const a = await saveCatalog(admin, "announcements", {
      title: "Test notice",
      content: "Class only",
      priority: "NORMAL",
      audience: { classId: keys.classId },
      publishedAt: new Date().toISOString(),
    });
    expect((await notices(student, f)).unread).toBe(1);
    await markRead(student, ids(a), true);
    expect((await notices(student, f)).unread).toBe(0);
    await saveCatalog(admin, "announcements", { isActive: false }, ids(a));
    expect((await notices(student, f)).total).toBe(0);
  });
  it("produces private CSV, XLSX and PDF reports and rejects foreign student scopes", async () => {
    await expect(exportReport(student, { ...f, studentId: other.id })).rejects.toThrow("Access denied");
    for (const format of ["csv", "xlsx", "pdf"] as const) {
      const res = await exportReport(student, { ...f, format, report: "results" });
      expect(res.headers.get("cache-control")).toContain("no-store");
      const data = Buffer.from(await res.arrayBuffer());
      if (format === "pdf") expect(data.subarray(0, 4).toString()).toBe("%PDF");
      if (format === "xlsx") expect(data.subarray(0, 2).toString()).toBe("PK");
      if (format === "csv") expect(data.toString()).toContain("Synthetic mathematics");
    }
  });
  it("does not invent a semester GPA when a report filter hides an incomplete course", async () => {
    const second = ids(
      await saveCatalog(admin, "subjects", {
        name: "Synthetic laboratory",
        code: "T102",
        type: "LAB",
        credits: 2,
        departmentId: keys.departmentId,
        curriculumSchemeId: scheme,
        assessmentRules: exampleAssessment,
      }),
    );
    await assign(admin, { classId: keys.classId, semesterId: keys.currentSemesterId, subjectId: second });
    const report = await exportReport(student, { ...f, subjectId: subject, report: "gpa", format: "csv" });
    const last = (await report.text()).trim().split("\r\n").at(-1);
    expect(last).toBe('"Synthetic Learner","S1 · 2026–27","3","","","1","2"');
  });
  it("preserves snapshot grading and prior enrollments during revision and class promotion", async () => {
    await saveCatalog(
      admin,
      "schemes",
      { passCriteria: { internal: 1, external: 1, aggregate: 45 } },
      scheme,
    );
    expect((await Offering.findOne())?.policy.passCriteria.aggregate).toBe(50);
    const term = ids(
      await saveCatalog(admin, "semesters", {
        semesterNumber: 2,
        academicYear: "2026–27",
        batchId: keys.batchId,
        curriculumSchemeId: scheme,
      }),
    );
    await promote(admin, { classId: keys.classId, semesterId: term });
    expect(
      await Enrollment.countDocuments({ studentId: student.id, semesterId: keys.currentSemesterId }),
    ).toBe(2);
  });
  it("invalidates sessions after reset, deactivation and explicit revocation", async () => {
    const reset = await accountAction(admin, other.id, "reset-password", {});
    expect(await liveActor(other.id, other.sessionVersion)).toBeUndefined();
    const a = await authenticate(other.username, reset.temporaryPassword, "unit");
    await User.updateOne({ _id: other.id }, { $unset: { canSkipPasswordChange: 1 } });
    await bootstrap();
    const required = (await liveActor(a!.id, a!.sessionVersion))!;
    expect(required).toMatchObject({ mustChangePassword: true, canSkipPasswordChange: false });
    await expect(skipPasswordChange(required)).rejects.toMatchObject({ status: 403 });
    await editStudent(admin, other.id, { isActive: false });
    expect(await authenticate(other.username, reset.temporaryPassword, "unit")).toBeNull();
    await editStudent(admin, other.id, { fullName: "Still inactive" });
    expect((await User.findById(other.id))?.isActive).toBe(false);
    await accountAction(admin, student.id, "revoke", {});
    expect(await liveActor(student.id, student.sessionVersion)).toBeUndefined();
  });
  it("provisions an authorized synthetic roster once and permits a personal password or continued coded access", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "semtrack-test-"));
    try {
      const file = path.join(dir, "synthetic.csv");
      await writeFile(file, "fullName,username,rollNumber\nFictional Example,fixture@example.invalid,001\n");
      process.env.AUTHORIZED_COHORT_FILE = file;
      process.env.COHORT_INITIAL_PASSWORD = secret;
      await provisionCohort();
      await provisionCohort();
      const user = await User.findOne({ username: "fixture@example.invalid" }).orFail();
      expect(await authenticate(user.username, secret, "unit")).toBeNull();
      const issued = await issueCodes(admin, { classId: String(user.classId) });
      expect(issued.credentials).toHaveLength(1);
      const a = await authenticate(user.username, secret, "unit", issued.credentials[0].accessCode);
      const actor = (await liveActor(a!.id, a!.sessionVersion))!;
      expect(actor.mustChangePassword).toBe(false);
      await changePassword(actor, secret, personal);
      expect(await authenticate(user.username, personal, "unit")).toBeTruthy();
      expect((await issueCodes(admin, { classId: String(user.classId) })).credentials).toHaveLength(0);
    } finally {
      delete process.env.AUTHORIZED_COHORT_FILE;
      delete process.env.COHORT_INITIAL_PASSWORD;
      await rm(path.join(dir, "synthetic.csv"), { force: true });
      await rm(dir, { recursive: true });
    }
  });
  it("preserves database records after reconnect and omits credentials from every audit payload", async () => {
    await mongoose.disconnect();
    await connect();
    expect(await Result.countDocuments({ studentId: student.id })).toBe(2);
    const logs = JSON.stringify(await AuditLog.find().lean());
    expect(logs).not.toContain("passwordHash");
    expect(logs).not.toContain("accessCodeHash");
    expect(logs).not.toContain(personal);
    expect(logs).not.toContain(secret);
  });
  it("requires opt-in for demo data and does not duplicate a seeded sample class", async () => {
    process.env.ENABLE_DEMO_DATA = "false";
    await expect(seedDemo()).rejects.toThrow("explicit opt-in");
    process.env.ENABLE_DEMO_DATA = "true";
    await seedDemo();
    await seedDemo();
    expect(await User.countDocuments({ username: /^demo\.learner/ })).toBe(10);
    const demo = await User.findOne({ username: "demo.learner01" }).orFail();
    expect(await Mark.countDocuments({ studentId: demo._id })).toBeGreaterThan(0);
    process.env.ENABLE_DEMO_DATA = "false";
  });
});
