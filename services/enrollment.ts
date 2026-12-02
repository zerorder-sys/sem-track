import { type ClientSession, Types } from "mongoose";
import {
  Batch,
  Classroom,
  Department,
  Enrollment,
  Examination,
  Offering,
  Scheme,
  Semester,
  Subject,
  User,
} from "@/models";
import { check, requireValue } from "@/lib/errors";
import type { Policy } from "@/lib/validation";
import { plain } from "@/lib/query";
import type { Actor } from "@/types/session";
import { record } from "./audit";

type Key = string | Types.ObjectId;
export async function validClass(classId: Key, semesterId: Key, session: ClientSession) {
  // The class write serializes concurrent account creation, promotion and subject assignment.
  const cls = requireValue(
    await Classroom.findOneAndUpdate(
      { _id: classId, isActive: true },
      { $inc: { revision: 1 } },
      { session, new: true },
    ),
    "Active class not found",
  );
  const semester = requireValue(
    await Semester.findOne({ _id: semesterId, batchId: cls.batchId, status: { $ne: "ARCHIVED" } }).session(
      session,
    ),
    "Semester is not available to this class",
  );
  check(
    await Department.exists({ _id: cls.departmentId, isActive: true }).session(session),
    "Department is inactive",
  );
  check(await Batch.exists({ _id: cls.batchId, isActive: true }).session(session), "Batch is inactive");
  return { cls, semester };
}
export async function enrollStudent(studentId: Key, classId: Key, semesterId: Key, session: ClientSession) {
  const offerings = await Offering.find({ classId, semesterId }).session(session).lean();
  if (!offerings.length) return;
  await Enrollment.bulkWrite(
    offerings.map((o) => ({
      updateOne: {
        filter: { studentId, offeringId: o._id },
        update: {
          $set: { status: "ACTIVE" },
          $setOnInsert: {
            classId: new Types.ObjectId(classId),
            semesterId: new Types.ObjectId(semesterId),
            subjectId: o.subjectId,
            academicSchemeVersion: o.policy.version,
          },
        },
        upsert: true,
      },
    })),
    { session },
  );
}
export async function assignOffering(
  actor: Actor,
  keys: { classId: string; semesterId: string; subjectId: string },
  session: ClientSession,
) {
  const { cls, semester } = await validClass(keys.classId, keys.semesterId, session);
  const subject = requireValue(
    await Subject.findOne({
      _id: keys.subjectId,
      departmentId: cls.departmentId,
      curriculumSchemeId: semester.curriculumSchemeId,
      isActive: true,
    })
      .session(session)
      .lean(),
    "Subject and semester must share the class department and curriculum",
  );
  const scheme = requireValue(
    await Scheme.findOne({ _id: semester.curriculumSchemeId, isActive: true }).session(session).lean(),
  );
  const policy: Policy = plain({
    subjectName: subject.name,
    subjectCode: subject.code,
    credits: subject.credits,
    version: scheme.version,
    schemeName: scheme.name,
    isVerified: scheme.isVerified,
    gradingScale: subject.gradingRules ?? scheme.gradingScale,
    calculationRules: scheme.calculationRules,
    passCriteria: subject.passCriteria ?? scheme.passCriteria,
    assessmentRules: subject.assessmentRules,
  });
  const { internalMaximum, externalMaximum } = policy.assessmentRules;
  check(
    policy.passCriteria.internal <= internalMaximum &&
      policy.passCriteria.external <= externalMaximum &&
      policy.passCriteria.aggregate <= internalMaximum + externalMaximum,
    "Pass minima exceed available points; configure subject-specific criteria",
  );
  const [offering] = await Offering.create([{ ...keys, policy }], { session });
  await Examination.insertMany(
    policy.assessmentRules.assessments.map((a) => ({
      ...keys,
      ...a,
      offeringId: offering._id,
      attemptNumber: 1,
    })),
    { session },
  );
  const students = await User.find({
    role: "STUDENT",
    classId: keys.classId,
    currentSemesterId: keys.semesterId,
    archivedAt: null,
  })
    .select("_id")
    .session(session)
    .lean();
  if (students.length)
    await Enrollment.insertMany(
      students.map((u) => ({
        ...keys,
        studentId: u._id,
        offeringId: offering._id,
        academicSchemeVersion: policy.version,
        status: "ACTIVE",
      })),
      { session },
    );
  await record(session, actor, "ASSIGN", "Offering", offering._id, null, keys);
  return offering;
}
