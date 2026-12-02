import { describe, expect, it } from "vitest";
import {
  calculate,
  cumulativeGpa,
  evaluate,
  round,
  selectAttempt,
  semesterGpa,
  targetMarks,
  type Evidence,
} from "@/lib/calculations";
import { exampleAssessment, exampleScheme } from "@/lib/example-scheme";
import { assessmentRules, type Policy } from "@/lib/validation";
import { csvCell } from "@/lib/security";
const p: Policy = {
  subjectName: "Test",
  subjectCode: "TEST",
  credits: 3,
  schemeName: "Unverified",
  version: 1,
  isVerified: false,
  gradingScale: exampleScheme.gradingScale,
  calculationRules: exampleScheme.calculationRules,
  passCriteria: { internal: 10, external: 20, aggregate: 50 },
  assessmentRules: exampleAssessment,
};
const scores: Evidence[] = exampleAssessment.assessments.map((a) => ({
  examinationType: a.examinationType,
  marksObtained: a.maximumMarks * 0.8,
  maximumMarks: a.maximumMarks,
  attendanceStatus: "PRESENT",
  submissionStatus: "VERIFIED",
}));
describe("weighted assessment engine", () => {
  it("scales each component against its own maximum", () =>
    expect(calculate(p, scores)).toMatchObject({
      internalMarks: 32,
      externalMarks: 48,
      totalMarks: 80,
      grade: "A",
      allVerified: true,
    }));
  it.each([null, 0])("distinguishes a missing mark from %s", (v) =>
    expect(calculate(p, [...scores.slice(0, 2), { ...scores[2], marksObtained: v }]).resultStatus).toBe(
      v === null ? "INCOMPLETE" : "FAIL",
    ),
  );
  it.each(["DRAFT", "REJECTED"] as const)("excludes %s entries", (status) =>
    expect(
      calculate(p, [...scores.slice(0, 2), { ...scores[2], submissionStatus: status }]).totalMarks,
    ).toBeNull(),
  );
  it("absent is a known zero, pending is unknown", () => {
    expect(
      calculate(p, [...scores.slice(0, 2), { ...scores[2], marksObtained: null, attendanceStatus: "ABSENT" }])
        .externalMarks,
    ).toBe(0);
    expect(
      calculate(p, [...scores.slice(0, 2), { ...scores[2], attendanceStatus: "PENDING" }]).externalMarks,
    ).toBeNull();
  });
  it("supports internal-only subjects and custom minima", () =>
    expect(
      calculate(
        {
          ...p,
          passCriteria: { internal: 0, external: 0, aggregate: 0 },
          assessmentRules: {
            internalMaximum: 40,
            externalMaximum: 0,
            assessments: exampleAssessment.assessments.slice(0, 2),
          },
        },
        scores.slice(0, 2),
      ),
    ).toMatchObject({ externalMarks: 0, grade: "A" }));
  it("handles configured rounding at boundaries", () => {
    expect(round(2.345, { precision: 2, rounding: "NEAREST" })).toBe(2.35);
    expect(round(2.345, { precision: 2, rounding: "DOWN" })).toBe(2.34);
    expect(round(0.001, { precision: 2, rounding: "UP" })).toBe(0.01);
  });
  it("rejects inconsistent subject weights", () =>
    expect(assessmentRules.safeParse({ ...exampleAssessment, internalMaximum: 39 }).success).toBe(false));
  it("keeps incomplete supplementary attempts from replacing a completed attempt", () => {
    const records = [
      { attemptNumber: 1, resultStatus: "FAIL" as const, gradePoint: 0 },
      { attemptNumber: 2, resultStatus: "PASS" as const, gradePoint: 8 },
      { attemptNumber: 3, resultStatus: "INCOMPLETE" as const, gradePoint: null },
    ];
    expect(selectAttempt(records, "LATEST").attemptNumber).toBe(2);
    expect(
      selectAttempt([...records, { attemptNumber: 4, resultStatus: "PASS", gradePoint: 6 }], "BEST")
        .attemptNumber,
    ).toBe(2);
  });
  it("applies failed/incomplete GPA policies and credit weights", () => {
    const s = { credits: 3, rules: p.calculationRules, result: evaluate(p, 32, 48) },
      fail = { ...s, credits: 1, result: evaluate(p, 32, 0) };
    expect(semesterGpa([s, fail]).gpa).toBe(6.75);
    expect(semesterGpa([s, { ...fail, rules: { ...p.calculationRules, failed: "EXCLUDE" } }]).gpa).toBe(9);
    expect(semesterGpa([s, { ...fail, result: undefined }]).withheld).toBe(true);
    expect(
      cumulativeGpa(
        [
          { gpa: 8, credits: 3, withheld: false },
          { gpa: 6, credits: 1, withheld: false },
        ],
        p.calculationRules,
      ),
    ).toBe(7.5);
  });
  it("solves the attainable minimum including pass minima and rounding", () => {
    const e = exampleAssessment.assessments[2];
    expect(targetMarks(p, 32, "A", e).required).toBe(80);
    expect(targetMarks(p, 32, null, e).required).toBe(34);
    expect(targetMarks(p, 5, "A", e).reason).toContain("internal");
    expect(targetMarks(p, 10, "A", e).required).toBeNull();
  });
  it("neutralizes spreadsheet formulas and preserves CSV quoting", () => {
    expect(csvCell(" \t=1+1")).toBe(`"' \t=1+1"`);
    expect(csvCell('a"b')).toBe('"a""b"');
    expect(csvCell(null)).toBe('""');
  });
});
