import { AuditLog, Semester, Subject, User } from "@/models";
import { check } from "@/lib/errors";
import type { Actor } from "@/types/session";
import type { Filters } from "@/lib/validation";
import { average, backlogList, cgpa, summarize, termHistory } from "@/lib/summary";
import { anonymousComparison, classScope, ledger, studentSemesters } from "./ledger";
import { notices } from "./notices";

export async function studentDashboard(actor: Actor, f: Filters) {
  const [all, semesters, messages, goal] = await Promise.all([
    ledger(actor, { ...f, semesterId: undefined }),
    studentSemesters(actor),
    notices(actor, { page: 1, limit: 3 }, true),
    User.findById(actor.id).select("goal").lean(),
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
  return {
    ...summary,
    subjects,
    history,
    progress,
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
    recent,
  };
}
