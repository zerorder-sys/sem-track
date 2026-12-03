import { z } from "zod";

export const id = z.string().regex(/^[0-9a-f]{24}$/i, "Select a valid record");
export const text = (max = 120) =>
  z
    .string()
    .trim()
    .min(1)
    .max(max)
    .regex(/^[^\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]*$/u, "Invalid control character");
export const username = z
  .string()
  .trim()
  .toLowerCase()
  .min(3)
  .max(120)
  .regex(/^[a-z0-9][a-z0-9._-]*(?:@[a-z0-9.-]+\.[a-z]{2,})?$/, "Use a username or college email address");
export const password = z
  .string()
  .min(12, "Use at least 12 characters")
  .refine((v) => new TextEncoder().encode(v).length <= 72, "Use at most 72 UTF-8 bytes");
export const stamp = z.iso.datetime({ offset: true });
export const amount = z.number().min(0).max(10000);
const year = z.number().int().min(2000).max(2150);
export const examTypes = [
  "SERIES_1",
  "SERIES_2",
  "ESE",
  "ASSIGNMENT",
  "ATTENDANCE",
  "PRACTICAL",
  "PROJECT",
  "VIVA",
  "OTHER",
] as const;
export const subjectTypes = ["THEORY", "PRACTICAL", "LAB", "ELECTIVE", "PROJECT", "SEMINAR"] as const;
export const attendanceTypes = ["PRESENT", "ABSENT", "PENDING"] as const;
export const submissionTypes = ["DRAFT", "SUBMITTED", "VERIFIED", "REJECTED"] as const;
export const passCriteria = z.strictObject({ internal: amount, external: amount, aggregate: amount });
export const gradeBand = z.strictObject({
  grade: text(12),
  minimumPercent: z.number().min(0).max(100),
  gradePoint: z.number().min(0).max(10),
});
export const gradingScale = z
  .array(gradeBand)
  .min(1)
  .max(25)
  .refine((b) => {
    const sorted = [...b].sort((a, c) => a.minimumPercent - c.minimumPercent);
    return (
      sorted[0].minimumPercent === 0 &&
      new Set(b.map((v) => v.grade)).size === b.length &&
      sorted.every(
        (v, i) =>
          !i || (v.minimumPercent > sorted[i - 1].minimumPercent && v.gradePoint >= sorted[i - 1].gradePoint),
      )
    );
  }, "Include a 0% band, unique grade names and increasing thresholds with nondecreasing points");
export const calculationRules = z.strictObject({
  precision: z.number().int().min(0).max(3),
  rounding: z.enum(["NEAREST", "DOWN", "UP"]),
  incomplete: z.enum(["WITHHOLD", "EXCLUDE"]),
  failed: z.enum(["ZERO", "EXCLUDE", "WITHHOLD"]),
  supplementary: z.enum(["BEST", "LATEST"]),
  carryInternal: z.boolean(),
});
export const assessment = z.strictObject({
  examinationName: text(80),
  examinationType: z.enum(examTypes),
  group: z.enum(["INTERNAL", "EXTERNAL"]),
  maximumMarks: amount.positive(),
  weightage: amount.positive(),
  allowDecimals: z.boolean(),
});
export const assessmentRules = z
  .strictObject({
    internalMaximum: amount,
    externalMaximum: amount,
    assessments: z.array(assessment).min(1).max(20),
  })
  .refine((r) => {
    const sum = (group: string) =>
      r.assessments.filter((x) => x.group === group).reduce((n, x) => n + x.weightage, 0);
    return (
      Math.abs(sum("INTERNAL") - r.internalMaximum) < 1e-7 &&
      Math.abs(sum("EXTERNAL") - r.externalMaximum) < 1e-7 &&
      new Set(r.assessments.map((x) => x.examinationType)).size === r.assessments.length
    );
  }, "Assessment contributions must sum to their group maximum; each examination type occurs once");
export const schemeInput = z
  .strictObject({
    name: text(),
    regulationYear: year,
    gradingScale,
    passCriteria,
    calculationRules,
    sourceReference: z.string().trim().max(400).default(""),
    isVerified: z.boolean().default(false),
    isActive: z.boolean().default(true),
  })
  .refine(
    (s) => !s.isVerified || /^https:\/\//.test(s.sourceReference),
    "A verified scheme requires an HTTPS university regulation reference",
  );
export const departmentInput = z.strictObject({
  name: text(),
  code: text(20).transform((v) => v.toUpperCase()),
  isActive: z.boolean().default(true),
});
export const batchInput = z
  .strictObject({
    name: text(),
    admissionYear: year,
    graduationYear: year,
    curriculumSchemeId: id,
    isActive: z.boolean().default(true),
  })
  .refine((x) => x.graduationYear > x.admissionYear, "Graduation must follow admission");
export const classInput = z.strictObject({
  name: text(),
  departmentId: id,
  batchId: id,
  currentSemesterId: id.nullable().default(null),
  isActive: z.boolean().default(true),
});
export const semesterInput = z
  .strictObject({
    semesterNumber: z.number().int().min(1).max(8),
    academicYear: text(24),
    batchId: id,
    curriculumSchemeId: id,
    startDate: stamp.nullable().default(null),
    endDate: stamp.nullable().default(null),
    status: z.enum(["PLANNED", "ACTIVE", "ARCHIVED"]).default("ACTIVE"),
  })
  .refine(
    (x) => !x.startDate || !x.endDate || Date.parse(x.startDate) <= Date.parse(x.endDate),
    "End date precedes start",
  );
export const subjectInput = z.strictObject({
  name: text(),
  code: text(30).transform((v) => v.toUpperCase()),
  credits: z.number().min(0).max(30),
  type: z.enum(subjectTypes),
  departmentId: id,
  curriculumSchemeId: id,
  assessmentRules,
  passCriteria: passCriteria.nullable().default(null),
  gradingRules: gradingScale.nullable().default(null),
  isActive: z.boolean().default(true),
});
export const offeringInput = z.strictObject({ classId: id, semesterId: id, subjectId: id });
export const examInput = assessment
  .extend({
    classId: id,
    semesterId: id,
    subjectId: id,
    opensAt: stamp.nullable().default(null),
    deadline: stamp.nullable().default(null),
    examDate: stamp.nullable().default(null),
    submissionsEnabled: z.boolean().default(true),
    isLocked: z.boolean().default(false),
    attemptNumber: z.number().int().min(1).max(20).default(1),
  })
  .refine(
    (x) => !x.opensAt || !x.deadline || Date.parse(x.opensAt) <= Date.parse(x.deadline),
    "Deadline precedes opening",
  );
export const studentInput = z.strictObject({
  fullName: text(),
  username,
  rollNumber: text(30),
  registrationNumber: z
    .string()
    .trim()
    .max(50)
    .transform((v) => v.toUpperCase() || undefined)
    .optional(),
  departmentId: id,
  batchId: id,
  classId: id,
  currentSemesterId: id,
  isActive: z.boolean().default(true),
});
export const staffRoles = ["ADMIN", "MANAGER"] as const;
export const staffInput = z.strictObject({
  fullName: text(),
  username,
  role: z.enum(staffRoles),
  isActive: z.boolean().default(true),
});
export const staffEditInput = z.strictObject({
  fullName: text().optional(),
  role: z.enum(staffRoles).optional(),
  isActive: z.boolean().optional(),
});
export const markInput = z.strictObject({
  examinationId: id,
  marksObtained: amount.nullable(),
  attendanceStatus: z.enum(attendanceTypes),
  version: z.number().int().min(0),
  submit: z.boolean().default(false),
});
export const announcementInput = z
  .strictObject({
    title: text(150),
    content: text(4000),
    priority: z.enum(["NORMAL", "IMPORTANT", "URGENT"]),
    audience: z.strictObject({
      departmentId: id.nullable().optional(),
      batchId: id.nullable().optional(),
      classId: id.nullable().optional(),
    }),
    publishedAt: stamp,
    expiresAt: stamp.nullable().default(null),
    isActive: z.boolean().default(true),
  })
  .refine(
    (a) => !a.expiresAt || Date.parse(a.expiresAt) > Date.parse(a.publishedAt),
    "Expiry must follow publication",
  );
export const brandingInput = z.strictObject({
  institutionName: text(120),
  appName: text(40),
  logo: z
    .string()
    .max(100000)
    .regex(/^(?:data:image\/(?:png|webp);base64,[A-Za-z0-9+/=]+)?$/),
});
export const filterInput = z.strictObject({
  departmentId: id.optional(),
  batchId: id.optional(),
  classId: id.optional(),
  semesterId: id.optional(),
  subjectId: id.optional(),
  examinationId: id.optional(),
  studentId: id.optional(),
  status: z.enum(submissionTypes).optional(),
  sort: z.enum(["recent", "rollNumber"]).optional(),
  q: z.string().trim().max(80).optional(),
  page: z.coerce.number().int().min(1).max(100000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  format: z.enum(["csv", "xlsx", "pdf"]).optional(),
  report: z.enum(["marks", "pending", "results", "performance", "gpa"]).optional(),
});
export type Filters = z.infer<typeof filterInput>;
export type Rules = z.infer<typeof calculationRules>;
export type Assessment = z.infer<typeof assessment>;
export type Policy = {
  subjectName: string;
  subjectCode: string;
  credits: number;
  version: number;
  schemeName: string;
  isVerified: boolean;
  gradingScale: z.infer<typeof gradingScale>;
  passCriteria: z.infer<typeof passCriteria>;
  calculationRules: Rules;
  assessmentRules: z.infer<typeof assessmentRules>;
};
