import type { z } from "zod";
import type { assessmentRules, schemeInput } from "./validation";
export const exampleScheme: z.input<typeof schemeInput> = {
  name: "Demonstration scheme · unverified",
  regulationYear: 2026,
  isVerified: false,
  sourceReference: "",
  passCriteria: { internal: 0, external: 0, aggregate: 50 },
  gradingScale: [
    { grade: "A", minimumPercent: 80, gradePoint: 9 },
    { grade: "B", minimumPercent: 65, gradePoint: 8 },
    { grade: "C", minimumPercent: 50, gradePoint: 6 },
    { grade: "F", minimumPercent: 0, gradePoint: 0 },
  ],
  calculationRules: {
    precision: 2,
    rounding: "NEAREST",
    incomplete: "WITHHOLD",
    failed: "ZERO",
    supplementary: "BEST",
    carryInternal: true,
  },
};
export const exampleAssessment: z.infer<typeof assessmentRules> = {
  internalMaximum: 40,
  externalMaximum: 60,
  assessments: [
    {
      examinationName: "Series 1",
      examinationType: "SERIES_1",
      group: "INTERNAL",
      maximumMarks: 50,
      weightage: 20,
      allowDecimals: false,
    },
    {
      examinationName: "Series 2",
      examinationType: "SERIES_2",
      group: "INTERNAL",
      maximumMarks: 50,
      weightage: 20,
      allowDecimals: false,
    },
    {
      examinationName: "Semester examination",
      examinationType: "ESE",
      group: "EXTERNAL",
      maximumMarks: 100,
      weightage: 60,
      allowDecimals: false,
    },
  ],
};
