import { z } from "zod";
import { Enrollment, Offering, Result } from "@/models";
import { amount, id, text } from "@/lib/validation";
import { check, requireValue } from "@/lib/errors";
import { transaction } from "@/lib/db";
import type { Actor } from "@/types/session";
import { record } from "./audit";

// Record an explicitly attested university result alongside the local calculation.
export async function attest(actor: Actor, input: unknown) {
  const v = z
    .strictObject({
      enrollmentId: id,
      attemptNumber: z.number().int().min(1).max(20),
      grade: text(12),
      gradePoint: z.number().min(0).max(10),
      internalMarks: amount,
      externalMarks: amount,
      resultStatus: z.enum(["PASS", "FAIL"]),
      sourceReference: text(240),
    })
    .parse(input);
  return transaction(async (session) => {
    const e = requireValue(await Enrollment.findById(v.enrollmentId).session(session).lean());
    const o = requireValue(await Offering.findById(e.offeringId).session(session).lean());
    check(
      v.internalMarks <= o.policy.assessmentRules.internalMaximum &&
        v.externalMarks <= o.policy.assessmentRules.externalMaximum,
      "Marks exceed configured maxima",
    );
    const previous = await Result.findOne({
      enrollmentId: e._id,
      attemptNumber: v.attemptNumber,
      isOfficial: true,
    })
      .session(session)
      .lean();
    const saved = await Result.findOneAndUpdate(
      { enrollmentId: e._id, attemptNumber: v.attemptNumber, isOfficial: true },
      {
        ...v,
        studentId: e.studentId,
        semesterId: e.semesterId,
        credits: o.policy.credits,
        totalMarks: v.internalMarks + v.externalMarks,
        allVerified: true,
        calculationSchemeVersion: o.policy.version,
        calculatedAt: new Date(),
      },
      { upsert: true, new: true, session, runValidators: true },
    );
    await record(session, actor, "ATTEST", "Result", saved._id, previous, saved, v.sourceReference);
    return saved;
  });
}
