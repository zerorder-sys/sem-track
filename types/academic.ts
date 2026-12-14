import type { Outcome } from "@/lib/calculations";
import type { Assessment, Policy } from "@/lib/validation";
export interface ResultView extends Outcome {
  attemptNumber: number;
  calculatedAt: string;
  clearedAt: string | null;
  isOfficial: boolean;
  sourceReference?: string;
}
export interface Course {
  id: string;
  studentId: string;
  studentName: string;
  subjectId: string;
  offeringId: string;
  classId: string;
  semesterId: string;
  semester: string;
  policy: Policy;
  results: ResultView[];
}
export interface MarkRow {
  examinationId: string;
  markId: string | null;
  enrollmentId: string;
  subjectId: string;
  studentId: string;
  classId: string;
  semesterId: string;
  studentName: string;
  subject: string;
  code: string;
  semester: string;
  examinationName: string;
  examinationType: Assessment["examinationType"];
  group: Assessment["group"];
  maximumMarks: number;
  weightage: number;
  allowDecimals: boolean;
  attemptNumber: number;
  marksObtained: number | null;
  version: number;
  attendanceStatus: "PRESENT" | "ABSENT" | "PENDING";
  submissionStatus: "MISSING" | "DRAFT" | "SUBMITTED" | "VERIFIED" | "REJECTED";
  isLocked: boolean;
  examLocked: boolean;
  editable: boolean;
  opensAt: string | null;
  deadline: string | null;
  examDate: string | null;
  submittedAt: string | null;
  verifiedAt: string | null;
  correctionNote: string | null;
}
export interface Ledger {
  courses: Course[];
  rows: MarkRow[];
}
export interface InternalCourse {
  semesterId: string;
  term: string;
  courseCode: string;
  courseName: string | null;
  credits: number | null;
  ltpCredits: string | null;
  internalMaximum: number;
  inferredMaximum: boolean;
  internal: number | null;
  internal1: number | null;
  internal1Maximum: number | null;
  internal2: number | null;
  internal2Maximum: number | null;
  attendancePercent: number | null;
  attended: number | null;
  held: number | null;
  source: string | null;
  students: number;
  classAverage: number | null;
  classAttendance: number | null;
  highest: number | null;
  lowest: number | null;
  semesterStatus: "PENDING" | "DECLARED";
  semesterMarks: number | null;
  semesterMaximum: number | null;
}
export type Point = { name: string; [key: string]: number | string | null };
export type SubjectReference = { code: string; name: string; credits: number };
