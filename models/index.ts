import mongoose, { Schema, type InferSchemaType, type Model } from "mongoose";
import { attendanceTypes, examTypes, submissionTypes, subjectTypes } from "@/lib/validation";

const options = { strict: "throw", timestamps: true, versionKey: false } as const;
const nested = { _id: false, strict: "throw" } as const;
const str = (maxlength = 120) => ({ type: String, required: true, trim: true, maxlength }) as const;
const num = (min = 0, max = 10000) => ({ type: Number, required: true, min, max }) as const;
const oid = { type: Schema.Types.ObjectId, required: true } as const;
const optId = { type: Schema.Types.ObjectId, default: null } as const;
const flag = { type: Boolean, default: true } as const;
const off = { type: Boolean, default: false } as const;
function model<S extends Schema>(name: string, schema: S, collection: string): Model<InferSchemaType<S>> {
  return (mongoose.models[name] || mongoose.model(name, schema, collection)) as Model<InferSchemaType<S>>;
}
const criteria = new Schema({ internal: num(), external: num(), aggregate: num() }, nested);
const band = new Schema({ grade: str(12), minimumPercent: num(0, 100), gradePoint: num(0, 10) }, nested);
const rules = new Schema(
  {
    precision: num(0, 3),
    rounding: { ...str(), enum: ["NEAREST", "UP", "DOWN"] as const },
    incomplete: { ...str(), enum: ["WITHHOLD", "EXCLUDE"] as const },
    failed: { ...str(), enum: ["ZERO", "EXCLUDE", "WITHHOLD"] as const },
    supplementary: { ...str(), enum: ["BEST", "LATEST"] as const },
    carryInternal: { type: Boolean, required: true },
  },
  nested,
);
const examFields = {
  examinationName: str(80),
  examinationType: { ...str(), enum: examTypes },
  maximumMarks: num(0.000001),
  group: { ...str(), enum: ["INTERNAL", "EXTERNAL"] as const },
  weightage: num(0.000001),
  allowDecimals: off,
};
const structure = new Schema(
  { internalMaximum: num(), externalMaximum: num(), assessments: [new Schema(examFields, nested)] },
  nested,
);
const snapshot = new Schema(
  {
    subjectName: str(),
    subjectCode: str(),
    credits: num(0, 30),
    version: num(1),
    schemeName: str(),
    isVerified: off,
    gradingScale: [band],
    passCriteria: { type: criteria, required: true },
    calculationRules: { type: rules, required: true },
    assessmentRules: { type: structure, required: true },
  },
  nested,
);

const user = new Schema(
  {
    fullName: str(),
    username: { ...str(120), lowercase: true, unique: true },
    passwordHash: { ...str(100), select: false },
    sharedCredential: off,
    suggestPasswordChange: off,
    accessCodeHash: { type: String, select: false },
    accessCodeIssued: off,
    role: { ...str(), enum: ["ADMIN", "MANAGER", "STUDENT"] as const },
    rollNumber: String,
    registrationNumber: { type: String, uppercase: true, trim: true },
    departmentId: optId,
    batchId: optId,
    classId: optId,
    currentSemesterId: optId,
    isActive: flag,
    archivedAt: Date,
    mustChangePassword: flag,
    canSkipPasswordChange: off,
    sessionVersion: { type: Number, default: 1 },
    loginIds: { type: [String], select: false, default: undefined },
    lastLoginAt: Date,
    goal: { type: Number, min: 0, max: 10, default: null, select: false },
    bootstrapKey: { type: String, select: false },
  },
  options,
);
user.index(
  { registrationNumber: 1 },
  { unique: true, partialFilterExpression: { registrationNumber: { $type: "string" } } },
);
user.index({ bootstrapKey: 1 }, { unique: true, sparse: true });
user.index({ role: 1, classId: 1, currentSemesterId: 1, isActive: 1 });
export const User = model("User", user, "users");
export const Department = model(
  "Department",
  new Schema({ name: str(), code: { ...str(), unique: true }, isActive: flag }, options),
  "departments",
);
export const Batch = model(
  "Batch",
  new Schema(
    {
      name: { ...str(), unique: true },
      admissionYear: num(2000, 2150),
      graduationYear: num(2000, 2150),
      curriculumSchemeId: oid,
      isActive: flag,
    },
    options,
  ),
  "batches",
);
const classroom = new Schema(
  {
    name: str(),
    departmentId: oid,
    batchId: oid,
    currentSemesterId: optId,
    isActive: flag,
    revision: { type: Number, default: 0 },
  },
  options,
);
classroom.index({ batchId: 1, departmentId: 1, name: 1 }, { unique: true });
export const Classroom = model("Classroom", classroom, "classes");
const scheme = new Schema(
  {
    name: str(),
    regulationYear: num(2000, 2150),
    gradingScale: [band],
    passCriteria: { type: criteria, required: true },
    calculationRules: { type: rules, required: true },
    sourceReference: { type: String, default: "" },
    isVerified: off,
    isActive: flag,
    version: { type: Number, default: 1, min: 1 },
  },
  options,
);
scheme.index({ name: 1, version: 1 }, { unique: true });
export const Scheme = model("Scheme", scheme, "curriculumSchemes");
const semester = new Schema(
  {
    semesterNumber: num(1, 8),
    academicYear: str(24),
    batchId: oid,
    curriculumSchemeId: oid,
    startDate: Date,
    endDate: Date,
    status: { ...str(), enum: ["PLANNED", "ACTIVE", "ARCHIVED"] as const },
  },
  options,
);
semester.index({ batchId: 1, semesterNumber: 1, academicYear: 1 }, { unique: true });
export const Semester = model("Semester", semester, "semesters");
const subject = new Schema(
  {
    name: str(),
    code: str(),
    credits: num(0, 30),
    type: { ...str(), enum: subjectTypes },
    departmentId: oid,
    curriculumSchemeId: oid,
    assessmentRules: { type: structure, required: true },
    passCriteria: criteria,
    gradingRules: { type: [band], default: null },
    isActive: flag,
  },
  options,
);
subject.index({ curriculumSchemeId: 1, departmentId: 1, code: 1 }, { unique: true });
export const Subject = model("Subject", subject, "subjects");
const scope = { semesterId: oid, classId: oid, subjectId: oid };
const offering = new Schema(
  { ...scope, policy: { type: snapshot, required: true }, revision: { type: Number, default: 0 } },
  options,
);
offering.index({ classId: 1, semesterId: 1, subjectId: 1 }, { unique: true });
export const Offering = model("Offering", offering, "offerings");
const enrollment = new Schema(
  {
    ...scope,
    studentId: oid,
    offeringId: oid,
    academicSchemeVersion: num(1),
    status: { ...str(), enum: ["ACTIVE", "HISTORICAL"] as const },
    revision: { type: Number, default: 0 },
  },
  options,
);
enrollment.index({ studentId: 1, offeringId: 1 }, { unique: true });
enrollment.index({ classId: 1, semesterId: 1, subjectId: 1 });
export const Enrollment = model("Enrollment", enrollment, "enrollments");
const examination = new Schema(
  {
    ...scope,
    ...examFields,
    offeringId: oid,
    opensAt: Date,
    deadline: Date,
    examDate: Date,
    isLocked: off,
    submissionsEnabled: flag,
    attemptNumber: num(1, 20),
    revision: { type: Number, default: 0 },
  },
  options,
);
examination.index({ offeringId: 1, attemptNumber: 1, examinationType: 1 }, { unique: true });
examination.index({ classId: 1, semesterId: 1, deadline: 1 });
export const Examination = model("Examination", examination, "examinations");
const mark = new Schema(
  {
    studentId: oid,
    enrollmentId: oid,
    examinationId: oid,
    marksObtained: { type: Number, min: 0, default: null },
    maximumMarksSnapshot: num(0.000001),
    attendanceStatus: { ...str(), enum: attendanceTypes },
    submissionStatus: { ...str(), enum: submissionTypes },
    submittedAt: Date,
    verifiedAt: Date,
    verifiedBy: optId,
    correctionNote: String,
    isLocked: off,
    version: num(1, Number.MAX_SAFE_INTEGER),
  },
  options,
);
mark.index({ studentId: 1, examinationId: 1 }, { unique: true });
mark.index({ examinationId: 1, submissionStatus: 1 });
mark.index({ enrollmentId: 1 });
export const Mark = model("Mark", mark, "marks");
const result = new Schema(
  {
    studentId: oid,
    enrollmentId: oid,
    semesterId: oid,
    attemptNumber: num(1, 20),
    internalMarks: Number,
    externalMarks: Number,
    totalMarks: Number,
    grade: String,
    gradePoint: Number,
    credits: num(0, 30),
    resultStatus: { ...str(), enum: ["PASS", "FAIL", "INCOMPLETE"] as const },
    isOfficial: off,
    allVerified: off,
    sourceReference: String,
    calculationSchemeVersion: num(1),
    calculatedAt: { type: Date, required: true },
    clearedAt: Date,
  },
  options,
);
result.index({ enrollmentId: 1, attemptNumber: 1, isOfficial: 1 }, { unique: true });
result.index({ studentId: 1, semesterId: 1 });
export const Result = model("Result", result, "results");
const audience = new Schema({ departmentId: optId, batchId: optId, classId: optId }, nested);
const announcement = new Schema(
  {
    title: str(150),
    content: str(4000),
    priority: { ...str(), enum: ["NORMAL", "IMPORTANT", "URGENT"] as const },
    audience: { type: audience, required: true },
    createdBy: oid,
    publishedAt: { type: Date, required: true },
    expiresAt: Date,
    isActive: flag,
  },
  options,
);
announcement.index({ isActive: 1, publishedAt: -1, expiresAt: 1 });
export const Announcement = model("Announcement", announcement, "announcements");
const notification = new Schema(
  { userId: oid, type: str(), title: str(150), message: str(4000), isRead: off, announcementId: optId },
  options,
);
notification.index({ userId: 1, isRead: 1, createdAt: -1 });
notification.index(
  { userId: 1, announcementId: 1 },
  { unique: true, partialFilterExpression: { announcementId: { $type: "objectId" } } },
);
export const Notification = model("Notification", notification, "notifications");
const audit = new Schema(
  {
    actorId: optId,
    action: str(),
    entityType: str(),
    entityId: optId,
    previousValue: Schema.Types.Mixed,
    newValue: Schema.Types.Mixed,
    reason: { type: String, maxlength: 500 },
  },
  options,
);
audit.index({ createdAt: -1 });
audit.index({ entityType: 1, entityId: 1, createdAt: -1 });
export const AuditLog = model("AuditLog", audit, "auditLogs");
const correction = new Schema(
  {
    studentId: oid,
    markId: oid,
    markVersion: num(1),
    requestedMarks: num(),
    reason: str(500),
    status: { ...str(), enum: ["OPEN", "APPROVED", "DENIED", "WITHDRAWN"] as const },
    reviewedBy: optId,
    reviewedAt: Date,
    reviewNote: String,
  },
  options,
);
correction.index({ markId: 1 }, { unique: true, partialFilterExpression: { status: "OPEN" } });
correction.index({ studentId: 1, status: 1 });
export const Correction = model("Correction", correction, "correctionRequests");
const throttle = new Schema(
  {
    key: { ...str(), unique: true },
    count: num(0, Number.MAX_SAFE_INTEGER),
    expiresAt: { type: Date, required: true, expires: 0 },
  },
  options,
);
export const Throttle = model("Throttle", throttle, "loginLimits");
export const Settings = model(
  "Settings",
  new Schema(
    {
      key: { ...str(), unique: true },
      institutionName: str(),
      appName: str(40),
      logo: { type: String, maxlength: 100000, default: "" },
    },
    options,
  ),
  "settings",
);
export async function initializeIndexes() {
  for (const m of Object.values(mongoose.models)) await m.createIndexes();
}
