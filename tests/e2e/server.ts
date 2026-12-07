import { spawn } from "node:child_process";
import mongoose from "mongoose";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import { randomBytes } from "node:crypto";
import { bootstrap } from "@/services/bootstrap";
import { liveActor } from "@/lib/auth";
import { exampleAssessment, exampleScheme } from "@/lib/example-scheme";
import { saveCatalog, assign } from "@/services/catalog";
import { createStudent, skipPasswordChange } from "@/services/accounts";
import { hashPassword } from "@/lib/security";
import { User } from "@/models";
import { fixturePassword } from "./credentials";
import { assessmentFixture } from "../assessment-fixture";
import { importAssessmentSheets } from "@/services/assessment-sheets";

async function main() {
  const mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 }, binary: { version: "8.0.16" } });
  Object.assign(process.env, {
    MONGODB_URI: mongo.getUri("semtrack_e2e"),
    AUTH_TRUST_HOST: "true",
    NEXTAUTH_URL: "http://127.0.0.1:3198",
    PORT: "3198",
    AUTH_SECRET: randomBytes(32).toString("hex"),
    ADMIN_NAME: "Fixture Administrator",
    ADMIN_USERNAME: "fixture.admin",
    ADMIN_INITIAL_PASSWORD: fixturePassword("admin"),
    ENABLE_DEMO_DATA: "false",
    AUTHORIZED_COHORT_FILE: "",
    NODE_ENV: "production",
    NEXT_TELEMETRY_DISABLED: "1",
  });
  await bootstrap();
  const user = await User.findOne({ role: "ADMIN" }).orFail(),
    admin = (await liveActor(String(user._id), user.sessionVersion))!;
  const id = (v: unknown) => String((v as { _id: unknown })._id);
  const departmentId = id(
      await saveCatalog(admin, "departments", { name: "Fixture Department", code: "FDE" }),
    ),
    curriculumSchemeId = id(await saveCatalog(admin, "schemes", exampleScheme));
  const batchId = id(
    await saveCatalog(admin, "batches", {
      name: "Fixture Batch",
      admissionYear: 2026,
      graduationYear: 2030,
      curriculumSchemeId,
    }),
  );
  const semesterId = id(
    await saveCatalog(admin, "semesters", {
      batchId,
      curriculumSchemeId,
      semesterNumber: 1,
      academicYear: "2026–27",
    }),
  );
  const classId = id(
    await saveCatalog(admin, "classes", {
      name: "Fixture classroom",
      departmentId,
      batchId,
      currentSemesterId: semesterId,
    }),
  );
  const subjectId = id(
    await saveCatalog(admin, "subjects", {
      name: "Synthetic Mathematics",
      code: "FIX101",
      credits: 3,
      type: "THEORY",
      departmentId,
      curriculumSchemeId,
      assessmentRules: exampleAssessment,
    }),
  );
  await assign(admin, { classId, semesterId, subjectId });
  await createStudent(admin, {
    username: "fixture.student",
    fullName: "Fictional Student",
    rollNumber: "001",
    departmentId,
    batchId,
    classId,
    currentSemesterId: semesterId,
    initialPassword: fixturePassword("student"),
  });
  await User.create({
    username: "qa.admin",
    fullName: "QA Administrator",
    role: "ADMIN",
    passwordHash: await hashPassword(fixturePassword("qa.admin")),
    mustChangePassword: false,
  });
  for (const name of ["browse", "workflow", "preferences", "shared"]) {
    const created = await createStudent(admin, {
      username: `qa.${name}`,
      fullName: `QA ${name}`,
      rollNumber: `QA-${name}`,
      departmentId,
      batchId,
      classId,
      currentSemesterId: semesterId,
      initialPassword: fixturePassword(`qa.${name}`),
    });
    await skipPasswordChange((await liveActor(created._id, 1))!);
    if (name === "shared")
      await User.updateOne({ _id: created._id }, { sharedCredential: true, suggestPasswordChange: true });
  }
  const printed = assessmentFixture("QA browse");
  const absent = { ...printed.rows[0], roll: 2, sourceName: "QA workflow", attended: null, held: null,
    attendancePercent: null, total: null, absent: true, summary: null,
    scores: printed.activities.map(() => ({ score: null, notation: null, percent: null })) };
  await importAssessmentSheets({
    departmentCode: "FDE", batchName: "Fixture Batch", className: "Fixture classroom",
    semesterNumber: 1, academicYear: "2026–27",
    sheets: [
      { ...printed, rows: [...printed.rows, absent] },
      { ...printed, key: "unidentified", courseCode: null, courseName: null, source: "Unlabelled fixture" },
    ],
  }, true);
  await mongoose.disconnect();
  const npm = process.env.npm_execpath;
  if (!npm) throw Error("Run the browser suite with npm run test:e2e");
  const service = spawn(process.execPath, [npm, "run", "start:render"], {
    stdio: "inherit",
    env: process.env,
  });
  async function stop() {
    service.kill("SIGTERM");
    await mongo.stop();
  }
  process.once("SIGTERM", stop);
  process.once("SIGINT", stop);
  service.on("exit", async (code) => {
    await mongo.stop();
    process.exitCode = code ?? 0;
  });
}
main().catch(() => {
  console.error("Test service could not initialize.");
  process.exit(1);
});
