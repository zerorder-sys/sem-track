import { cumulativeGpa, selectAttempt, semesterGpa } from "./calculations";
import type { Course, Ledger, MarkRow, Point } from "@/types/academic";

export function effective(course: Course) {
  return selectAttempt(
    course.results.filter((r) => !r.isOfficial),
    course.policy.calculationRules.supplementary,
  );
}
export function percent(r: MarkRow) {
  if (!["VERIFIED", "SUBMITTED"].includes(r.submissionStatus) || r.attendanceStatus === "PENDING")
    return null;
  return r.attendanceStatus === "ABSENT"
    ? 0
    : r.marksObtained === null
      ? null
      : (100 * r.marksObtained) / r.maximumMarks;
}
const one = (n: number) => Math.round(n * 10) / 10;
function mean(numbers: number[]) {
  return numbers.length ? one(numbers.reduce((a, b) => a + b, 0) / numbers.length) : null;
}
export function average(rows: MarkRow[]) {
  return mean(rows.map(percent).filter((v): v is number => v !== null));
}
export function termHistory(courses: Course[]) {
  return [...Map.groupBy(courses, (c) => c.semesterId)]
    .map(([id, group]) => ({
      id,
      name: group[0].semester,
      ...semesterGpa(
        group.map((c) => ({
          credits: c.policy.credits,
          result: effective(c),
          rules: c.policy.calculationRules,
        })),
      ),
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}
export function cgpa(courses: Course[]) {
  return courses.length ? cumulativeGpa(termHistory(courses), courses[0].policy.calculationRules) : null;
}
export function backlogList(courses: Course[]) {
  return courses
    .filter((c) => c.results.some((r) => !r.isOfficial && r.resultStatus === "FAIL"))
    .map((c) => ({
      subject: c.policy.subjectName,
      semester: c.semester,
      status: effective(c)?.resultStatus === "PASS" ? "CLEARED" : "ACTIVE",
      clearedAt: effective(c)?.clearedAt ?? null,
      attempts: c.results,
    }));
}
export function summarize({ courses, rows }: Ledger) {
  const complete = courses.map(effective).filter((r) => r && r.resultStatus !== "INCOMPLETE"),
    passed = complete.filter((r) => r?.resultStatus === "PASS").length;
  const scored = rows.map(percent).filter((v): v is number => v !== null);
  const subjects: Point[] = [...Map.groupBy(courses, (c) => `${c.subjectId}:${c.semesterId}`)].map(
    ([, group]) => {
      const sample = rows.filter(
        (r) =>
          r.subjectId === group[0].subjectId && r.semesterId === group[0].semesterId && r.attemptNumber === 1,
      );
      const category = (type: string) => average(sample.filter((r) => r.examinationType === type));
      const s1 = category("SERIES_1"),
        s2 = category("SERIES_2"),
        values = sample
          .map(percent)
          .filter((v): v is number => v !== null)
          .sort((a, b) => a - b);
      const middle = Math.floor(values.length / 2),
        results = group.map(effective).filter((r) => r && r.resultStatus !== "INCOMPLETE");
      return {
        name: group[0].policy.subjectCode,
        subject: group[0].policy.subjectName,
        average: average(sample),
        series1: s1,
        series2: s2,
        ese: category("ESE"),
        improvement: s1 === null || s2 === null ? null : one(s2 - s1),
        highest: values.at(-1) ?? null,
        lowest: values[0] ?? null,
        median: values.length
          ? one((values[middle] + values[Math.floor((values.length - 1) / 2)]) / 2)
          : null,
        failure: results.length
          ? one((100 * results.filter((r) => r?.resultStatus === "FAIL").length) / results.length)
          : null,
        missing: sample.filter((r) => ["MISSING", "REJECTED", "DRAFT"].includes(r.submissionStatus)).length,
      };
    },
  );
  const pending = rows.filter((r) => ["DRAFT", "REJECTED", "MISSING"].includes(r.submissionStatus)).length;
  return {
    expected: rows.length,
    pending,
    submitted: rows.filter((r) => r.submissionStatus === "SUBMITTED").length,
    verified: rows.filter((r) => r.submissionStatus === "VERIFIED").length,
    classAverage: mean(scored),
    passed,
    failed: complete.length - passed,
    passPercentage: complete.length ? one((100 * passed) / complete.length) : null,
    backlogs: backlogList(courses).filter((b) => b.status === "ACTIVE").length,
    subjects,
    distribution: [0, 20, 40, 60, 80].map((n) => ({
      name: n === 80 ? "80–100" : `${n}–<${n + 20}`,
      count: scored.filter((v) => v >= n && (n === 80 || v < n + 20)).length,
    })),
    completion: ["MISSING", "DRAFT", "SUBMITTED", "VERIFIED", "REJECTED"].map((s) => ({
      name: s,
      count: rows.filter((r) => r.submissionStatus === s).length,
    })),
    progress: [...Map.groupBy(rows, (r) => r.semester)]
      .map(([name, r]) => ({ name, average: average(r) }))
      .sort((a, b) => a.name.localeCompare(b.name)),
    insights: subjects
      .flatMap((s) => [
        ...(typeof s.improvement === "number" && s.improvement > 0
          ? [`${s.subject} improved by ${s.improvement} percentage points from Series 1 to Series 2.`]
          : []),
        ...(Number(s.missing) > 0
          ? [`${s.subject}: ${s.missing} assessment${s.missing === 1 ? "" : "s"} awaiting submission.`]
          : []),
        ...(Number(s.failure) > 0
          ? [`${s.subject} needs attention under its configured pass criteria.`]
          : []),
      ])
      .slice(0, 8),
  };
}
