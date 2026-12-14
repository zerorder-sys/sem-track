import type { z } from "zod";
import type { assessmentRules } from "./validation";

/**
 * KTU 2024 B.Tech Semester 1 · CSE (Cyber Security).
 *
 * Course identities and credits are taken from the KTU 2024 scheme. The
 * assessment components mirror the maxima printed on the college's S1
 * assessment sheets: 5 attendance + 20 series assessments + 15 assignments
 * (40 internal), plus a 60-mark end-semester examination.
 *
 * The end-semester examination is configured at 60/60 so the raw score and the
 * contribution match the scheme's CIE/ESE split. Adjust the raw maximum in the
 * examination editor before entering marks if the college paper is scored
 * differently. This file does not verify the curriculum scheme or its grading
 * rules.
 */
type AssessmentRules = z.infer<typeof assessmentRules>;
type Assessment = AssessmentRules["assessments"][number];

const assessment = (value: Assessment) => value;

function internalComponents(assignmentMaximum: number): AssessmentRules {
  return {
    internalMaximum: 40,
    externalMaximum: 60,
    assessments: [
      assessment({
        examinationName: "Internal 1",
        examinationType: "SERIES_1",
        group: "INTERNAL",
        maximumMarks: 40,
        weightage: 10,
        allowDecimals: true,
      }),
      assessment({
        examinationName: "Internal 2",
        examinationType: "SERIES_2",
        group: "INTERNAL",
        maximumMarks: 40,
        weightage: 10,
        allowDecimals: true,
      }),
      assessment({
        examinationName: "Assignments",
        examinationType: "ASSIGNMENT",
        group: "INTERNAL",
        maximumMarks: assignmentMaximum,
        weightage: 15,
        allowDecimals: true,
      }),
      assessment({
        examinationName: "Attendance",
        examinationType: "ATTENDANCE",
        group: "INTERNAL",
        maximumMarks: 5,
        weightage: 5,
        allowDecimals: false,
      }),
      assessment({
        examinationName: "Semester examination",
        examinationType: "ESE",
        group: "EXTERNAL",
        maximumMarks: 60,
        weightage: 60,
        allowDecimals: false,
      }),
    ],
  };
}

function totalInternalComponents(): AssessmentRules {
  return {
    internalMaximum: 40,
    externalMaximum: 60,
    assessments: [
      assessment({
        examinationName: "Internal assessment",
        examinationType: "OTHER",
        group: "INTERNAL",
        maximumMarks: 40,
        weightage: 40,
        allowDecimals: true,
      }),
      assessment({
        examinationName: "Semester examination",
        examinationType: "ESE",
        group: "EXTERNAL",
        maximumMarks: 60,
        weightage: 60,
        allowDecimals: false,
      }),
    ],
  };
}

export interface KtuCourse {
  code: string;
  name: string;
  credits: number;
  ltp: string;
  type: "THEORY";
  assessmentRules: AssessmentRules;
}

export const ktuS1Courses: KtuCourse[] = [
  {
    code: "GAMAT101",
    name: "Mathematics for Information Science – 1",
    credits: 3,
    ltp: "3-0-0-0",
    type: "THEORY",
    assessmentRules: internalComponents(100),
  },
  {
    code: "GMEST103",
    name: "Engineering Graphics and Computer Aided Drawing",
    credits: 3,
    ltp: "2-0-2-0",
    type: "THEORY",
    assessmentRules: internalComponents(15),
  },
  {
    code: "GXEST104",
    name: "Introduction to Electrical and Electronics Engineering",
    credits: 4,
    ltp: "4-0-0-0",
    type: "THEORY",
    assessmentRules: internalComponents(30),
  },
  {
    code: "GBPHT121",
    name: "Physics for Electrical Science",
    credits: 4,
    ltp: "3-0-2-0",
    type: "THEORY",
    // The source sheet reports only a final internal total and attendance, so
    // no series split is invented here.
    assessmentRules: totalInternalComponents(),
  },
  {
    code: "UCEST105",
    name: "Algorithmic Thinking with Python",
    credits: 4,
    ltp: "3-0-2-0",
    type: "THEORY",
    // The source sheet reports only a final internal total and attendance, so
    // no series split is invented here.
    assessmentRules: totalInternalComponents(),
  },
];
