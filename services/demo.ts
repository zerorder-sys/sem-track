import {
  Batch,
  Classroom,
  Department,
  Examination,
  Offering,
  Scheme,
  Semester,
  Settings,
  Subject,
  User,
  Announcement,
} from "@/models";
import { exampleAssessment, exampleScheme } from "@/lib/example-scheme";
import { check } from "@/lib/errors";
import { hashPassword, temporaryPassword } from "@/lib/security";
import { transaction } from "@/lib/db";
import { liveActor } from "@/lib/auth";
import { assignOffering, enrollStudent } from "./enrollment";
import { reviewMark, saveMarks } from "./marks";
import { record } from "./audit";

export async function seedDemo() {
  check(
    process.env.ENABLE_DEMO_DATA === "true" && process.env.NODE_ENV !== "production",
    "Demo seeding requires explicit opt-in outside production",
  );
  if (await Settings.exists({ key: "demo:complete" })) return;
  const admin = await User.findOne({ role: "ADMIN" }).orFail(),
    actor = (await liveActor(String(admin._id), admin.sessionVersion))!;
  // Existing demo accounts are never reset. No usable shared default password is created.
  const hashes = await Promise.all(Array.from({ length: 10 }, () => hashPassword(temporaryPassword())));
  const ids = await transaction(async (session) => {
    const scheme = await Scheme.findOneAndUpdate(
      { name: exampleScheme.name, version: 1 },
      { $setOnInsert: exampleScheme },
      { session, new: true, upsert: true },
    );
    const dept = await Department.findOneAndUpdate(
      { code: "DEMO-CS" },
      { $setOnInsert: { name: "Demonstration · Cyber Security" } },
      { session, new: true, upsert: true },
    );
    const batch = await Batch.findOneAndUpdate(
      { name: "Demo 2026–2030" },
      { $setOnInsert: { admissionYear: 2026, graduationYear: 2030, curriculumSchemeId: scheme._id } },
      { session, new: true, upsert: true },
    );
    const sem = await Semester.findOneAndUpdate(
      { semesterNumber: 1, academicYear: "Demo 2026–27", batchId: batch._id },
      { $setOnInsert: { curriculumSchemeId: scheme._id, status: "ACTIVE" } },
      { session, upsert: true, new: true },
    );
    const cls = await Classroom.findOneAndUpdate(
      { name: "Demo cohort", departmentId: dept._id, batchId: batch._id },
      { $setOnInsert: { currentSemesterId: sem._id } },
      { session, upsert: true, new: true },
    );
    for (const [i, name] of [
      "Engineering Mathematics",
      "Applied Physics",
      "Programming Foundations",
    ].entries()) {
      const subject = await Subject.findOneAndUpdate(
        { code: `DEMO10${i + 1}`, departmentId: dept._id, curriculumSchemeId: scheme._id },
        { $setOnInsert: { name, credits: 3, type: "THEORY", assessmentRules: exampleAssessment } },
        { session, new: true, upsert: true },
      );
      if (
        !(await Offering.exists({ subjectId: subject._id, classId: cls._id, semesterId: sem._id }).session(
          session,
        ))
      )
        await assignOffering(
          actor,
          { subjectId: String(subject._id), classId: String(cls._id), semesterId: String(sem._id) },
          session,
        );
    }
    const students = [];
    for (let n = 1; n <= 10; n++) {
      const name = `demo.learner${String(n).padStart(2, "0")}`,
        existing = await User.findOne({ username: name }).session(session);
      check(
        !existing || String(existing.classId) === String(cls._id),
        "Demo identifier already used outside the demo class",
      );
      const student =
        existing ??
        (
          await User.create(
            [
              {
                username: name,
                fullName: `Fictional Learner ${n}`,
                rollNumber: `D${n}`,
                passwordHash: hashes[n - 1],
                role: "STUDENT",
                classId: cls._id,
                batchId: batch._id,
                departmentId: dept._id,
                currentSemesterId: sem._id,
                mustChangePassword: false,
              },
            ],
            { session },
          )
        )[0];
      await enrollStudent(student._id, cls._id, sem._id, session);
      students.push(String(student._id));
    }
    await Announcement.updateOne(
      { title: "Welcome to the demonstration workspace", "audience.classId": cls._id },
      {
        $setOnInsert: {
          content:
            "These are fictional academic records. All grading boundaries in the demo curriculum are unverified examples.",
          priority: "NORMAL",
          publishedAt: new Date(),
          audience: { classId: cls._id },
          createdBy: admin._id,
        },
      },
      { upsert: true, session },
    );
    return { students, classId: cls._id };
  });
  const exams = await Examination.find({ classId: ids.classId, attemptNumber: 1 }).sort("_id").lean();
  const { Mark } = await import("@/models");
  for (const [i, key] of ids.students.entries()) {
    const user = await User.findById(key).orFail(),
      student = await liveActor(key, user.sessionVersion);
    if (!student || user.mustChangePassword) continue;
    for (const [j, e] of exams.entries()) {
      if ((i + j) % 17 === 0 || (await Mark.exists({ studentId: key, examinationId: e._id }))) continue;
      const score = Math.round(e.maximumMarks * (i === 3 ? 0.32 : 0.57 + ((i * 3 + j * 5) % 38) / 100));
      await saveMarks(student, {
        examinationId: String(e._id),
        marksObtained: score,
        version: 0,
        attendanceStatus: "PRESENT",
        submit: true,
      });
      if ((i + j) % 3 !== 0) {
        const m = await Mark.findOne({ studentId: key, examinationId: e._id }).orFail();
        await reviewMark(actor, String(m._id), { action: "VERIFY", version: m.version });
      }
    }
  }
  await transaction(async (session) => {
    await Settings.updateOne(
      { key: "demo:complete" },
      { institutionName: "Synthetic demo", appName: "SemTrack" },
      { upsert: true, session },
    );
    await record(session, actor, "SEED_DEMO", "Class", ids.classId);
  });
}
