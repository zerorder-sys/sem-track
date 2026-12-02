import type { Assessment, Policy, Rules } from "./validation";

export type Standing = "INCOMPLETE" | "PASS" | "FAIL";
export interface Outcome {
  internalMarks: number | null;
  externalMarks: number | null;
  totalMarks: number | null;
  grade: string | null;
  gradePoint: number | null;
  resultStatus: Standing;
  allVerified: boolean;
}
export interface Evidence {
  examinationType: Assessment["examinationType"];
  marksObtained: number | null;
  maximumMarks: number;
  attendanceStatus: "PRESENT" | "PENDING" | "ABSENT";
  submissionStatus: "DRAFT" | "SUBMITTED" | "VERIFIED" | "REJECTED";
}
export function round(value: number, rules: Pick<Rules, "precision" | "rounding">) {
  const scale = 10 ** rules.precision,
    v = Math.round(value * scale * 1e8) / 1e8;
  return (
    (rules.rounding === "UP" ? Math.ceil(v) : rules.rounding === "DOWN" ? Math.floor(v) : Math.round(v)) /
    scale
  );
}
export function evaluate(
  policy: Policy,
  internal: number | null,
  external: number | null,
  allVerified = false,
): Outcome {
  const r = policy.calculationRules;
  const base = {
    internalMarks: internal === null ? null : round(internal, r),
    externalMarks: external === null ? null : round(external, r),
  };
  if (base.internalMarks === null || base.externalMarks === null)
    return {
      ...base,
      totalMarks: null,
      grade: null,
      gradePoint: null,
      resultStatus: "INCOMPLETE",
      allVerified: false,
    };
  const totalMarks = round(base.internalMarks + base.externalMarks, r),
    p = policy.passCriteria;
  if (base.internalMarks < p.internal || base.externalMarks < p.external || totalMarks < p.aggregate)
    return { ...base, totalMarks, grade: "F", gradePoint: 0, resultStatus: "FAIL", allVerified };
  const maximum = policy.assessmentRules.internalMaximum + policy.assessmentRules.externalMaximum;
  const percent = (totalMarks / maximum) * 100;
  const band = [...policy.gradingScale]
    .sort((a, b) => b.minimumPercent - a.minimumPercent)
    .find((b) => percent + 1e-9 >= b.minimumPercent)!;
  return {
    ...base,
    totalMarks,
    grade: band.grade,
    gradePoint: band.gradePoint,
    resultStatus: "PASS",
    allVerified,
  };
}
export function calculate(
  policy: Policy,
  evidence: Evidence[],
  carried?: { marks: number | null; verified: boolean },
): Outcome {
  let allVerified = true;
  function groupScore(group: Assessment["group"]) {
    if (group === "INTERNAL" && carried) {
      allVerified &&= carried.verified;
      return carried.marks;
    }
    let score = 0;
    for (const spec of policy.assessmentRules.assessments.filter((a) => a.group === group)) {
      const e = evidence.find((v) => v.examinationType === spec.examinationType);
      if (
        !e ||
        !["SUBMITTED", "VERIFIED"].includes(e.submissionStatus) ||
        e.attendanceStatus === "PENDING" ||
        (e.attendanceStatus === "PRESENT" && e.marksObtained === null)
      )
        return null;
      if (e.submissionStatus !== "VERIFIED") allVerified = false;
      score += ((e.attendanceStatus === "ABSENT" ? 0 : e.marksObtained!) / e.maximumMarks) * spec.weightage;
    }
    return score;
  }
  const internal = groupScore("INTERNAL"),
    external = groupScore("EXTERNAL");
  return evaluate(policy, internal, external, allVerified);
}
export type Attempt = Pick<Outcome, "resultStatus" | "gradePoint"> & { attemptNumber: number };
export function selectAttempt<T extends Attempt>(attempts: T[], rule: Rules["supplementary"]) {
  const sorted = [...attempts].sort((a, b) => b.attemptNumber - a.attemptNumber);
  const complete = sorted.filter((a) => a.resultStatus !== "INCOMPLETE");
  if (rule === "BEST")
    complete.sort(
      (a, b) =>
        Number(b.resultStatus === "PASS") - Number(a.resultStatus === "PASS") ||
        (b.gradePoint ?? 0) - (a.gradePoint ?? 0),
    );
  return complete[0] ?? sorted[0];
}
export function semesterGpa(
  subjects: { credits: number; result?: Pick<Outcome, "resultStatus" | "gradePoint">; rules: Rules }[],
) {
  let points = 0,
    credits = 0,
    withheld = false;
  for (const s of subjects) {
    if (!s.credits) continue;
    const status = s.result?.resultStatus ?? "INCOMPLETE";
    if (status === "INCOMPLETE") {
      withheld ||= s.rules.incomplete === "WITHHOLD";
      continue;
    }
    if (status === "FAIL" && s.rules.failed !== "ZERO") {
      withheld ||= s.rules.failed === "WITHHOLD";
      continue;
    }
    credits += s.credits;
    points += s.credits * (s.result?.gradePoint ?? 0);
  }
  return { credits, gpa: !credits || withheld ? null : round(points / credits, subjects[0].rules), withheld };
}
export function cumulativeGpa(
  semesters: { credits: number; gpa: number | null; withheld: boolean }[],
  rules: Rules,
) {
  const credits = semesters.reduce((sum, s) => sum + (s.gpa === null ? 0 : s.credits), 0);
  if (!credits || semesters.some((s) => s.withheld)) return null;
  return round(semesters.reduce((sum, s) => sum + s.credits * (s.gpa ?? 0), 0) / credits, rules);
}
export function targetMarks(
  policy: Policy,
  internal: number,
  targetGrade: string | null,
  exam: { maximumMarks: number; weightage: number; allowDecimals: boolean },
  otherExternal = 0,
) {
  const band = policy.gradingScale.find((b) => b.grade === targetGrade);
  const qualifies = (mark: number) => {
    const outcome = evaluate(policy, internal, otherExternal + (mark / exam.maximumMarks) * exam.weightage);
    if (outcome.resultStatus !== "PASS") return false;
    return (
      !band ||
      (outcome.totalMarks! * 100) /
        (policy.assessmentRules.internalMaximum + policy.assessmentRules.externalMaximum) +
        1e-9 >=
        band.minimumPercent
    );
  };
  if (round(internal, policy.calculationRules) < policy.passCriteria.internal)
    return { required: null, reason: "The internal pass minimum has not been met." };
  const scale = exam.allowDecimals ? 100 : 1;
  let lo = 0,
    hi = Math.floor(exam.maximumMarks * scale + 1e-8);
  if (!qualifies(hi / scale))
    return { required: null, reason: "Even full marks in this examination would fall short of the target." };
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (qualifies(mid / scale)) hi = mid;
    else lo = mid + 1;
  }
  return { required: lo / scale, reason: null };
}
