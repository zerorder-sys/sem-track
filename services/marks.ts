import { z } from "zod";
import type { ClientSession, Types } from "mongoose";
import {
  AuditLog,
  Classroom,
  Correction,
  Enrollment,
  Examination,
  Mark,
  Notification,
  Offering,
  Result,
  Semester,
  User,
} from "@/models";
import { calculate, type Evidence, type Outcome } from "@/lib/calculations";
import { transaction } from "@/lib/db";
import { check, requireValue } from "@/lib/errors";
import { amount, attendanceTypes, id, markInput, text, type Policy } from "@/lib/validation";
import type { Actor } from "@/types/session";
import { record } from "./audit";

export function validateScore(
  value: number | null,
  attendance: string,
  maximum: number,
  decimals: boolean,
  submitting: boolean,
) {
  if (attendance !== "PRESENT") {
    check(value === null, "Absent and pending assessments have no numeric mark");
    return;
  }
  if (value === null) {
    check(!submitting, "Enter marks or select absent / pending");
    return;
  }
  check(Number.isFinite(value) && value >= 0 && value <= maximum, `Marks must be between 0 and ${maximum}`);
  check(
    decimals ? Math.abs(Math.round(value * 100) - value * 100) < 1e-7 : Number.isInteger(value),
    decimals ? "Use at most two decimal places" : "This examination requires whole marks",
  );
}
async function recalculate(enrollmentId: Types.ObjectId, session: ClientSession) {
  const enrollment = requireValue(
    await Enrollment.findByIdAndUpdate(
      enrollmentId,
      { $inc: { revision: 1 } },
      { session, new: true },
    ).lean(),
  );
  const offering = requireValue(await Offering.findById(enrollment.offeringId).session(session).lean());
  const exams = await Examination.find({ offeringId: offering._id }).session(session).lean();
  const marks = await Mark.find({ enrollmentId }).session(session).lean();
  const priorResults = await Result.find({ enrollmentId, isOfficial: false }).session(session).lean();
  const numbers = [
    ...new Set(
      exams.filter((e) => marks.some((m) => m.examinationId.equals(e._id))).map((e) => e.attemptNumber),
    ),
  ].sort((a, b) => a - b);
  let first: Outcome | undefined,
    internalVerified = false;
  for (const n of numbers) {
    const evidence: Evidence[] = exams
      .filter((e) => e.attemptNumber === n)
      .flatMap((e) => {
        const m = marks.find((m) => m.examinationId.equals(e._id));
        return m
          ? [
              {
                examinationType: e.examinationType,
                marksObtained: m.marksObtained ?? null,
                maximumMarks: m.maximumMarksSnapshot,
                attendanceStatus: m.attendanceStatus,
                submissionStatus: m.submissionStatus,
              },
            ]
          : [];
      });
    const policy: Policy = offering.policy;
    const outcome = calculate(
      policy,
      evidence,
      n > 1 && policy.calculationRules.carryInternal
        ? { marks: first?.internalMarks ?? null, verified: internalVerified }
        : undefined,
    );
    if (n === 1) {
      first = outcome;
      internalVerified = policy.assessmentRules.assessments
        .filter((a) => a.group === "INTERNAL")
        .every((a) =>
          evidence.some((e) => e.examinationType === a.examinationType && e.submissionStatus === "VERIFIED"),
        );
    }
    const old = priorResults.find((r) => r.attemptNumber === n);
    await Result.updateOne(
      { enrollmentId, attemptNumber: n, isOfficial: false },
      {
        $set: {
          ...outcome,
          studentId: enrollment.studentId,
          semesterId: enrollment.semesterId,
          credits: policy.credits,
          calculationSchemeVersion: policy.version,
          calculatedAt: new Date(),
          clearedAt: n > 1 && outcome.resultStatus === "PASS" ? (old?.clearedAt ?? new Date()) : null,
        },
      },
      { session, upsert: true, runValidators: true },
    );
  }
}
async function writeStudentMark(
  actor: Actor,
  v: z.infer<typeof markInput>,
  session: ClientSession,
  markId?: string,
) {
  const exam = requireValue(
    await Examination.findOneAndUpdate(
      { _id: v.examinationId },
      { $inc: { revision: 1 } },
      { session, new: true },
    ).lean(),
  );
  const enrollment = requireValue(
    await Enrollment.findOne({
      studentId: actor.id,
      offeringId: exam.offeringId,
      classId: actor.classId,
      status: "ACTIVE",
    })
      .session(session)
      .lean(),
    "Examination not assigned",
  );
  check(
    (await Semester.exists({ _id: exam.semesterId, status: "ACTIVE" }).session(session)) &&
      (await Classroom.exists({ _id: exam.classId, isActive: true }).session(session)),
    "Class or semester is not open for marks entry",
    409,
  );
  const mark = await Mark.findOne({ studentId: actor.id, examinationId: exam._id }).session(session);
  if (markId) check(mark && String(mark._id) === markId, "Mark not found", 404);
  const now = new Date();
  check(
    !exam.isLocked &&
      exam.submissionsEnabled &&
      (!exam.opensAt || exam.opensAt <= now) &&
      (!exam.deadline || exam.deadline >= now),
    "Marks entry is closed",
    409,
  );
  check(
    !mark?.isLocked && !["VERIFIED", "SUBMITTED"].includes(mark?.submissionStatus ?? ""),
    "Request a correction for submitted or locked marks",
    409,
  );
  check((mark?.version ?? 0) === v.version, "This mark has changed. Reload before saving.", 409);
  if (exam.attemptNumber > 1) {
    check(
      await Result.exists({
        enrollmentId: enrollment._id,
        attemptNumber: exam.attemptNumber - 1,
        resultStatus: "FAIL",
        isOfficial: false,
      }).session(session),
      "No eligible failed attempt",
      403,
    );
    const policy = requireValue(await Offering.findById(exam.offeringId).session(session).lean()).policy;
    check(
      !policy.calculationRules.carryInternal || exam.group !== "INTERNAL",
      "Internal marks carry forward",
    );
  }
  validateScore(v.marksObtained, v.attendanceStatus, exam.maximumMarks, exam.allowDecimals, v.submit);
  const previous = mark?.toObject();
  const doc =
    mark ??
    new Mark({
      studentId: actor.id,
      examinationId: exam._id,
      enrollmentId: enrollment._id,
      maximumMarksSnapshot: exam.maximumMarks,
    });
  doc.set({
    marksObtained: v.marksObtained,
    attendanceStatus: v.attendanceStatus,
    submissionStatus: v.submit ? "SUBMITTED" : "DRAFT",
    submittedAt: v.submit ? now : null,
    version: v.version + 1,
    correctionNote: null,
  });
  await doc.save({ session });
  await record(session, actor, v.submit ? "SUBMIT" : "DRAFT", "Mark", doc._id, previous, doc);
  return doc;
}
export async function saveMarks(actor: Actor, input: unknown, bulk = false, markId?: string) {
  const items = bulk
    ? z
        .strictObject({ items: z.array(markInput).min(1).max(60) })
        .parse(input)
        .items.map((v) => ({ ...v, submit: true }))
    : [markInput.parse(input)];
  check(new Set(items.map((i) => i.examinationId)).size === items.length, "Duplicate examination");
  return transaction(async (session) => {
    check(
      await User.exists({
        _id: actor.id,
        isActive: true,
        sessionVersion: actor.sessionVersion,
        mustChangePassword: false,
      }).session(session),
      "Session expired",
      401,
    );
    const saved = [];
    for (const v of items) saved.push(await writeStudentMark(actor, v, session, markId));
    for (const enrollmentId of new Set(saved.map((m) => String(m.enrollmentId))))
      await recalculate(saved.find((m) => String(m.enrollmentId) === enrollmentId)!.enrollmentId, session);
    return bulk ? saved : saved[0];
  });
}
const reviewInput = z.strictObject({
  action: z.enum(["EDIT", "VERIFY", "REJECT", "LOCK", "UNLOCK"]),
  reason: text(500).optional(),
  version: z.number().int().positive(),
  marksObtained: amount.nullable().optional(),
  attendanceStatus: z.enum(attendanceTypes).optional(),
});
export async function enterAdministrativeMark(actor: Actor, input: unknown) {
  const v = z
    .strictObject({
      enrollmentId: id,
      examinationId: id,
      marksObtained: amount.nullable(),
      attendanceStatus: z.enum(attendanceTypes),
      reason: text(500),
    })
    .parse(input);
  return transaction(async (session) => {
    const enroll = requireValue(await Enrollment.findById(v.enrollmentId).session(session).lean());
    const exam = requireValue(
      await Examination.findOneAndUpdate(
        { _id: v.examinationId, offeringId: enroll.offeringId },
        { $inc: { revision: 1 } },
        { new: true, session },
      ).lean(),
      "Examination not assigned to this enrollment",
    );
    check(
      !(await Mark.exists({ studentId: enroll.studentId, examinationId: exam._id }).session(session)),
      "A mark already exists; review it instead",
      409,
    );
    if (exam.attemptNumber > 1)
      check(
        await Result.exists({
          enrollmentId: enroll._id,
          attemptNumber: exam.attemptNumber - 1,
          resultStatus: "FAIL",
          isOfficial: false,
        }).session(session),
        "No eligible failed attempt",
      );
    validateScore(v.marksObtained, v.attendanceStatus, exam.maximumMarks, exam.allowDecimals, true);
    const [mark] = await Mark.create(
      [
        {
          studentId: enroll.studentId,
          enrollmentId: enroll._id,
          examinationId: exam._id,
          marksObtained: v.marksObtained,
          maximumMarksSnapshot: exam.maximumMarks,
          attendanceStatus: v.attendanceStatus,
          submissionStatus: "SUBMITTED",
          submittedAt: new Date(),
          version: 1,
          correctionNote: v.reason,
        },
      ],
      { session },
    );
    await record(session, actor, "ENTER", "Mark", mark._id, null, mark, v.reason);
    await recalculate(enroll._id, session);
    return mark;
  });
}
async function review(actor: Actor, key: string, v: z.infer<typeof reviewInput>, session: ClientSession) {
  const mark = requireValue(await Mark.findById(id.parse(key)).session(session));
  check(mark.version === v.version, "Mark changed; refresh the review", 409);
  const previous = mark.toObject(),
    exam = requireValue(await Examination.findById(mark.examinationId).session(session).lean());
  if (v.action === "EDIT" || v.action === "REJECT") check(v.reason, "Enter a reason for this decision");
  if (v.action === "EDIT") {
    check(v.marksObtained !== undefined && v.attendanceStatus, "Provide both score and attendance");
    validateScore(v.marksObtained, v.attendanceStatus, mark.maximumMarksSnapshot, exam.allowDecimals, true);
    mark.set({
      marksObtained: v.marksObtained,
      attendanceStatus: v.attendanceStatus,
      submissionStatus: "SUBMITTED",
      submittedAt: new Date(),
      verifiedAt: null,
      verifiedBy: null,
      correctionNote: v.reason,
    });
  } else if (v.action === "VERIFY" || v.action === "REJECT") {
    check(mark.submissionStatus === "SUBMITTED", "Only submitted marks can be reviewed", 409);
    if (v.action === "VERIFY")
      check(mark.attendanceStatus !== "PENDING", "Pending results cannot be verified");
    mark.set({
      submissionStatus: v.action === "VERIFY" ? "VERIFIED" : "REJECTED",
      verifiedBy: v.action === "VERIFY" ? actor.id : null,
      verifiedAt: v.action === "VERIFY" ? new Date() : null,
      correctionNote: v.reason,
    });
  } else mark.isLocked = v.action === "LOCK";
  mark.version++;
  await mark.save({ session });
  await record(session, actor, v.action, "Mark", mark._id, previous, mark, v.reason);
  await recalculate(mark.enrollmentId, session);
  await Notification.create(
    [
      {
        userId: mark.studentId,
        type: "MARK_REVIEW",
        title: `${exam.examinationName}: ${mark.submissionStatus.toLowerCase()}`,
        message: v.reason || `Your mark was reviewed (${v.action.toLowerCase()}).`,
      },
    ],
    { session },
  );
  return mark;
}
export async function reviewMark(actor: Actor, key: string, input: unknown) {
  const v = reviewInput.parse(input);
  return transaction((s) => review(actor, key, v, s));
}
export async function bulkVerify(actor: Actor, input: unknown) {
  const { items } = z
    .strictObject({
      items: z
        .array(z.strictObject({ id, version: z.number().int().positive() }))
        .min(1)
        .max(60),
    })
    .parse(input);
  return transaction(async (session) => {
    for (const item of items)
      await review(actor, item.id, { action: "VERIFY", version: item.version }, session);
    return { verified: items.length };
  });
}
export async function requestCorrection(actor: Actor, input: unknown) {
  const v = z.strictObject({ markId: id, requestedMarks: amount, reason: text(500) }).parse(input);
  return transaction(async (session) => {
    const m = requireValue(
      await Mark.findOne({ _id: v.markId, studentId: actor.id }).session(session).lean(),
    );
    const e = requireValue(await Examination.findById(m.examinationId).session(session).lean());
    validateScore(v.requestedMarks, "PRESENT", m.maximumMarksSnapshot, e.allowDecimals, true);
    check(
      m.isLocked ||
        e.isLocked ||
        !e.submissionsEnabled ||
        (e.deadline && e.deadline < new Date()) ||
        ["VERIFIED", "SUBMITTED"].includes(m.submissionStatus),
      "Edit this draft directly",
    );
    const [req] = await Correction.create(
      [{ ...v, studentId: actor.id, markVersion: m.version, status: "OPEN" }],
      { session },
    );
    await record(session, actor, "REQUEST_CORRECTION", "Correction", req._id, null, v);
    return req;
  });
}
export async function resolveCorrection(actor: Actor, key: string, input: unknown) {
  const v = z.strictObject({ approve: z.boolean(), reason: text(500) }).parse(input);
  return transaction(async (session) => {
    const req = requireValue(
      await Correction.findOne({ _id: id.parse(key), status: "OPEN" }).session(session),
    );
    if (v.approve)
      await review(
        actor,
        String(req.markId),
        {
          action: "EDIT",
          version: req.markVersion,
          reason: v.reason,
          marksObtained: req.requestedMarks,
          attendanceStatus: "PRESENT",
        },
        session,
      );
    req.set({
      reviewedBy: actor.id,
      reviewedAt: new Date(),
      status: v.approve ? "APPROVED" : "DENIED",
      reviewNote: v.reason,
    });
    await req.save({ session });
    await record(
      session,
      actor,
      "REVIEW_CORRECTION",
      "Correction",
      req._id,
      null,
      { status: req.status },
      v.reason,
    );
    await Notification.create(
      [
        {
          userId: req.studentId,
          type: "CORRECTION",
          title: `Correction ${req.status.toLowerCase()}`,
          message: v.reason,
        },
      ],
      { session },
    );
    return req;
  });
}
export async function withdrawCorrection(actor: Actor, key: string) {
  return transaction(async (session) => {
    const req = requireValue(
      await Correction.findOneAndUpdate(
        { _id: id.parse(key), studentId: actor.id, status: "OPEN" },
        { status: "WITHDRAWN" },
        { session, new: true },
      ),
    );
    await record(session, actor, "WITHDRAW_CORRECTION", "Correction", req._id);
    return req;
  });
}
export async function markHistory(actor: Actor, key: string) {
  requireValue(
    await Mark.exists({ _id: id.parse(key), ...(actor.role === "STUDENT" && { studentId: actor.id }) }),
  );
  return AuditLog.find({ entityType: "Mark", entityId: key })
    .sort("-createdAt")
    .limit(100)
    .select(
      "action previousValue.marksObtained previousValue.submissionStatus newValue.marksObtained newValue.submissionStatus reason createdAt",
    )
    .lean();
}
