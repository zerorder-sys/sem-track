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
export type Point = { name: string; [key: string]: number | string | null };
