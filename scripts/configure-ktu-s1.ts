import "./load-env";
import { isDeepStrictEqual } from "node:util";
import mongoose from "mongoose";
import { connect, transaction } from "@/lib/db";
import { ktuS1Courses, type KtuCourse } from "@/lib/ktu-s1";
import { subjectInput } from "@/lib/validation";
import { plain } from "@/lib/query";
import { Batch, Classroom, Department, Offering, Scheme, Semester, Subject, User } from "@/models";
import { saveCatalog } from "@/services/catalog";
import { assignOffering } from "@/services/enrollment";
import type { Actor } from "@/types/session";

/**
 * Configure the KTU 2024 Semester 1 courses for one class.
 *
 * Preview by default; pass --apply to write. The script only sets course
 * identities, credits and assessment maxima. It does not verify the curriculum
 * scheme, grading scale or pass criteria, and it never marks an existing scheme
 * as verified.
 *
 * Usage:
 *   npm run configure:ktu-s1
 *   npm run configure:ktu-s1 -- --apply
 *   npm run configure:ktu-s1 -- --apply --department=CSE-CS --batch="2026–2030" --class="Cyber Security"
 */

interface Options {
  apply: boolean;
  department: string;
  batch: string | null;
  className: string;
  semester: number;
}

function options(): Options {
  const args = process.argv.slice(2);
  const value = (name: string) =>
    args.find((arg) => arg.startsWith(`--${name}=`))?.slice(name.length + 3);
  const unknown = args.filter(
    (arg) => arg !== "--apply" && !/^--(department|batch|class|semester)=/.test(arg),
  );
  if (unknown.length) throw new Error(`Unknown arguments: ${unknown.join(" ")}`);
  const semester = Number(value("semester") ?? 1);
  if (!Number.isInteger(semester) || semester < 1 || semester > 8)
    throw new Error("--semester must be an integer from 1 to 8");
  return {
    apply: args.includes("--apply"),
    department: value("department") ?? "CSE-CS",
    batch: value("batch") ?? null,
    className: value("class") ?? "Cyber Security",
    semester,
  };
}

function subjectPayload(
  course: KtuCourse,
  departmentId: string,
  schemeId: string,
  existing: { passCriteria?: unknown; gradingRules?: unknown } | null,
) {
  return subjectInput.parse({
    name: course.name,
    code: course.code,
    credits: course.credits,
    type: course.type,
    departmentId,
    curriculumSchemeId: schemeId,
    assessmentRules: course.assessmentRules,
    passCriteria: existing?.passCriteria ?? null,
    gradingRules: existing?.gradingRules ?? null,
    isActive: true,
  });
}

function actorFrom(admin: {
  _id: unknown;
  fullName: string;
  username: string;
  departmentId?: unknown;
  batchId?: unknown;
  classId?: unknown;
  currentSemesterId?: unknown;
  sessionVersion?: number;
  mustChangePassword?: boolean;
  canSkipPasswordChange?: boolean;
}): Actor {
  return {
    id: String(admin._id),
    role: "ADMIN",
    fullName: admin.fullName,
    username: admin.username,
    sessionVersion: admin.sessionVersion ?? 1,
    mustChangePassword: admin.mustChangePassword ?? false,
    canSkipPasswordChange: admin.canSkipPasswordChange ?? false,
    departmentId: admin.departmentId ? String(admin.departmentId) : null,
    batchId: admin.batchId ? String(admin.batchId) : null,
    classId: admin.classId ? String(admin.classId) : null,
    currentSemesterId: admin.currentSemesterId ? String(admin.currentSemesterId) : null,
  };
}

async function main() {
  const input = options();
  await connect();

  const department = await Department.findOne({
    code: input.department.toUpperCase(),
    isActive: true,
  }).lean();
  if (!department)
    throw new Error(`No active department with code ${input.department.toUpperCase()}`);

  const batches = await Batch.find({
    ...(input.batch ? { name: input.batch } : {}),
    isActive: true,
  })
    .sort({ admissionYear: -1 })
    .lean();
  if (batches.length !== 1)
    throw new Error(
      batches.length
        ? `More than one batch matches. Pass --batch=<name>. Available: ${batches.map((b) => b.name).join(", ")}`
        : `No active batch${input.batch ? ` named ${input.batch}` : ""}`,
    );
  const batch = batches[0];

  const classes = await Classroom.find({
    name: input.className,
    departmentId: department._id,
    batchId: batch._id,
    isActive: true,
  }).lean();
  if (classes.length !== 1)
    throw new Error(
      classes.length
        ? `More than one class matches ${input.className}`
        : `No active class named ${input.className} in ${department.code} / ${batch.name}`,
    );
  const classroom = classes[0];

  const semester = await Semester.findOne({
    batchId: batch._id,
    semesterNumber: input.semester,
    status: { $ne: "ARCHIVED" },
  })
    .sort({ status: 1, academicYear: -1 })
    .lean();
  if (!semester) throw new Error(`No semester S${input.semester} for ${batch.name}`);

  const scheme = await Scheme.findOne({
    _id: semester.curriculumSchemeId,
    isActive: true,
  }).lean();
  if (!scheme) throw new Error("The semester has no active curriculum scheme");

  const admin = await User.findOne({ role: "ADMIN", isActive: true })
    .select(
      "_id fullName username departmentId batchId classId currentSemesterId sessionVersion mustChangePassword canSkipPasswordChange",
    )
    .lean();
  if (!admin)
    throw new Error("An active administrator is required to record the configuration audit trail");
  const actor = actorFrom(admin);

  const existingSubjects = await Subject.find({
    departmentId: department._id,
    curriculumSchemeId: semester.curriculumSchemeId,
    code: { $in: ktuS1Courses.map((course) => course.code) },
  }).lean();
  const subjectsByCode = new Map(existingSubjects.map((subject) => [subject.code, subject]));
  const offerings = await Offering.find({
    classId: classroom._id,
    semesterId: semester._id,
    subjectId: { $in: existingSubjects.map((subject) => subject._id) },
  }).lean();
  const offeredSubjects = new Set(offerings.map((offering) => String(offering.subjectId)));

  const plan = ktuS1Courses.map((course) => {
    const existing = subjectsByCode.get(course.code);
    const payload = subjectPayload(
      course,
      String(department._id),
      String(semester.curriculumSchemeId),
      existing ?? null,
    );
    const unchanged =
      existing &&
      existing.name === payload.name &&
      existing.credits === payload.credits &&
      existing.type === payload.type &&
      isDeepStrictEqual(plain(existing.assessmentRules), plain(payload.assessmentRules));
    return {
      course,
      existing,
      payload,
      subjectAction: existing ? (unchanged ? "unchanged" : "update") : "create",
      offeringAction:
        existing && offeredSubjects.has(String(existing._id)) ? "existing" : "assign",
    };
  });

  console.info(
    [
      `KTU S1 · ${department.code} / ${batch.name} / ${classroom.name} / S${semester.semesterNumber}`,
      `Scheme: ${scheme.name} · ${scheme.isVerified ? "verified" : "NOT verified"}`,
      "Assessment split: Internal 1, Internal 2, assignments and attendance for courses with a printed series split;",
      "a single internal total for courses whose sheets report only that total. ESE is created at 60 marks.",
      `Mode: ${input.apply ? "APPLY" : "preview"}${input.apply ? "" : " (pass --apply to write)"}`,
      "",
    ].join("\n"),
  );

  for (const item of plan) {
    console.info(
      `${item.course.code.padEnd(10)} ${String(item.course.credits).padStart(2)} cr  ` +
        `${item.subjectAction.padEnd(9)} ${item.offeringAction.padEnd(8)} ${item.course.name}`,
    );
  }
  console.info("");

  if (!input.apply) {
    console.info("No writes made. Review the plan, then pass --apply.");
    return;
  }

  const result = await transaction(async (session) => {
    let created = 0;
    let updated = 0;
    let assigned = 0;
    for (const item of plan) {
      let subjectId: string;
      if (item.subjectAction === "unchanged") {
        subjectId = String(item.existing!._id);
      } else {
        const saved = await saveCatalog(
          actor,
          "subjects",
          item.payload,
          item.existing ? String(item.existing._id) : undefined,
          session,
        );
        subjectId = String(saved._id);
        if (item.existing) updated++;
        else created++;
      }
      if (item.offeringAction === "assign") {
        await assignOffering(
          actor,
          {
            classId: String(classroom._id),
            semesterId: String(semester._id),
            subjectId,
          },
          session,
        );
        assigned++;
      }
    }
    return { created, updated, assigned };
  });

  console.info(
    `Configured ${plan.length} subjects: ${result.created} created, ${result.updated} updated, ` +
      `${result.assigned} offerings assigned with their examinations.`,
  );
  if (!scheme.isVerified)
    console.info(
      "The scheme remains unverified. Review KTU grading, pass criteria and the ESE paper scale before relying on GPA output.",
    );
}

main()
  .catch((error: unknown) => {
    console.error(
      `KTU S1 configuration did not complete: ${error instanceof Error ? error.message : "Unknown error"}`,
    );
    if (error instanceof Error && error.stack) console.error(error.stack);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
