import { AuditLog, Semester, Subject, User } from "@/models";
import { check } from "@/lib/errors";
import type { Actor } from "@/types/session";
import type { Filters } from "@/lib/validation";
import type { InternalCourse, MarkRow } from "@/types/academic";
import { average, backlogList, cgpa, summarize, termHistory } from "@/lib/summary";
import { anonymousComparison, classScope, ledger, studentSemesters } from "./ledger";
import { blankInternalCourse, staffInternalCourses, studentInternalCourses } from "./internal-analytics";
import { notices } from "./notices";

const round = (value: number) => Math.round(value * 100) / 100;
const mean = (values: number[]) =>
  values.length ? round(values.reduce((total, value) => total + value, 0) / values.length) : null;

function mergeInternalCourses(
  references: { code: string; name: string; credits: number; semesterId: string; term: string }[],
  reported: InternalCourse[],
) {
  const byKey = new Map(reported.map((course) => [`${course.semesterId}:${course.courseCode}`, course]));
  const merged = references.map(
    (course) =>
      byKey.get(`${course.semesterId}:${course.code}`) ?? blankInternalCourse(course),
  );
  const seen = new Set(merged.map((course) => `${course.semesterId}:${course.courseCode}`));
  for (const course of reported) {
    const key = `${course.semesterId}:${course.courseCode}`;
    if (!seen.has(key)) {
      merged.push(course);
      seen.add(key);
    }
  }
  return merged.sort((a, b) =>
    `${a.term}:${a.courseCode}`.localeCompare(`${b.term}:${b.courseCode}`),
  );
}

function semesterFields(course: InternalCourse, rows: MarkRow[]): InternalCourse {
  const examinations = rows.filter(
    (row) =>
      row.code === course.courseCode &&
      row.semesterId === course.semesterId &&
      row.examinationType === "ESE" &&
      row.attemptNumber === 1,
  );
  const scored = examinations.filter(
    (row) =>
      row.marksObtained !== null && ["SUBMITTED", "VERIFIED"].includes(row.submissionStatus),
  );
  return {
    ...course,
    semesterStatus: scored.length ? "DECLARED" : "PENDING",
    semesterMarks: scored.length ? mean(scored.map((row) => row.marksObtained!)) : null,
    semesterMaximum: examinations[0]?.maximumMarks ?? course.semesterMaximum,
  };
}

export async function studentDashboard(actor: Actor, f: Filters) {
  const [all, semesters, messages, goal, internalCourses] = await Promise.all([
    ledger(actor, { ...f, semesterId: undefined }),
    studentSemesters(actor),
    notices(actor, { page: 1, limit: 3 }, true),
    User.findById(actor.id).select("goal").lean(),
    studentInternalCourses(actor),
  ]);
  const semesterId = f.semesterId ?? actor.currentSemesterId;
  if (semesterId)
    check(
      semesters.some((s) => String(s._id) === semesterId),
      "Semester not assigned",
      404,
    );
  const courses = all.courses.filter((c) => c.semesterId === semesterId),
    rows = all.rows.filter((r) => r.semesterId === semesterId);
  const summary = summarize({ courses, rows }),
    history = termHistory(all.courses),
    peers = await anonymousComparison(courses);
  const subjects = summary.subjects.map((s) => ({
    ...s,
    classAverage: peers.get(courses.find((c) => c.policy.subjectCode === s.name)!.offeringId) ?? null,
  }));
  const progress = [...Map.groupBy(all.rows, (r) => r.semester)]
    .map(([name, rows]) => ({ name, average: average(rows) }))
    .sort((a, b) => a.name.localeCompare(b.name));
  const internals = mergeInternalCourses(
    courses.map((course) => ({
      code: course.policy.subjectCode,
      name: course.policy.subjectName,
      credits: course.policy.credits,
      semesterId: course.semesterId,
      term: course.semester,
    })),
    internalCourses.filter((course) => course.semesterId === semesterId),
  ).map((course) => semesterFields(course, rows));
  return {
    ...summary,
    subjects,
    history,
    progress,
    internals,
    cgpa: cgpa(all.courses),
    sgpa: history.find((s) => s.id === semesterId)?.gpa ?? null,
    semesters,
    semesterId,
    subjectCount: courses.length,
    series1: average(rows.filter((r) => r.examinationType === "SERIES_1")),
    series2: average(rows.filter((r) => r.examinationType === "SERIES_2")),
    ese: average(rows.filter((r) => r.examinationType === "ESE")),
    goal: goal?.goal ?? null,
    notices: messages,
    backlogList: backlogList(all.courses),
    deadlines: rows
      .filter(
        (r) =>
          r.deadline &&
          new Date(r.deadline) > new Date() &&
          !["SUBMITTED", "VERIFIED"].includes(r.submissionStatus),
      )
      .sort((a, b) => a.deadline!.localeCompare(b.deadline!))
      .slice(0, 8),
  };
}
export async function adminDashboard(actor: Actor, f: Filters) {
  const [data, classes] = await Promise.all([ledger(actor, f), classScope(f)]);
  const ids = classes.map((c) => c._id),
    filtered = !!(
      f.classId ||
      f.batchId ||
      f.departmentId ||
      f.semesterId ||
      f.examinationId ||
      f.subjectId ||
      f.studentId
    );
  const subject = f.subjectId ? await Subject.findById(f.subjectId).select("code").lean() : null;
  const reported = await staffInternalCourses(ids, f.semesterId, {
    subjectCode: subject?.code,
    studentId: f.studentId,
  });
  const references = [...Map.groupBy(data.courses, (c) => `${c.semesterId}:${c.policy.subjectCode}`)].map(
    ([, group]) => {
      const course = group[0];
      return {
        code: course.policy.subjectCode,
        name: course.policy.subjectName,
        credits: course.policy.credits,
        semesterId: course.semesterId,
        term: course.semester,
      };
    },
  );
  const internals = mergeInternalCourses(references, reported).map((course) =>
    semesterFields(course, data.rows),
  );
  const users: Record<string, unknown> = { role: "STUDENT", classId: { $in: ids } };
  if (f.studentId) users._id = f.studentId;
  if (f.semesterId || f.subjectId || f.examinationId)
    users._id = { $in: data.courses.map((c) => c.studentId) };
  const [students, activeStudents, activeSemesters, totalSubjects, recent] = await Promise.all([
    User.countDocuments(users),
    User.countDocuments({ ...users, isActive: true }),
    Semester.countDocuments({
      status: "ACTIVE",
      ...(f.semesterId
        ? { _id: f.semesterId }
        : filtered
          ? { batchId: { $in: classes.map((c) => c.batchId) } }
          : {}),
    }),
    filtered
      ? Promise.resolve(new Set(data.courses.map((c) => c.subjectId)).size)
      : Subject.countDocuments({ isActive: true }),
    AuditLog.find({
      actorId: { $in: await User.distinct("_id", { role: { $in: ["ADMIN", "MANAGER"] } }) },
    })
      .select("action entityType createdAt")
      .sort("-createdAt")
      .limit(5)
      .lean(),
  ]);
  return {
    ...summarize(data),
    students,
    activeStudents,
    activeSemesters,
    totalSubjects,
    totalClasses: classes.length,
    internals,
    recent,
  };
}
