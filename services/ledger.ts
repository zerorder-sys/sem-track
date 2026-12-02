import { Batch, Classroom, Enrollment, Examination, Mark, Offering, Result, Semester, User } from "@/models";
import { check, requireValue } from "@/lib/errors";
import { plain } from "@/lib/query";
import type { Filters } from "@/lib/validation";
import type { Actor } from "@/types/session";
import type { Course, Ledger, MarkRow, ResultView } from "@/types/academic";
import { Types, type PipelineStage } from "mongoose";
import { literalSearch } from "@/lib/query";
const iso = (d?: Date | null) => d?.toISOString() ?? null;
export async function studentSemesters(actor: Actor) {
  const ids = await Enrollment.distinct("semesterId", { studentId: actor.id });
  if (actor.currentSemesterId) ids.push(new Types.ObjectId(actor.currentSemesterId));
  return Semester.find({ _id: { $in: ids } })
    .select("semesterNumber academicYear status curriculumSchemeId")
    .sort("semesterNumber academicYear")
    .lean();
}
export async function classScope(f: Filters) {
  const where: Record<string, unknown> = {};
  if (f.departmentId) where.departmentId = f.departmentId;
  if (f.batchId) where.batchId = f.batchId;
  if (f.classId) where._id = f.classId;
  return Classroom.find(where).lean();
}
async function enrollmentScope(actor: Actor, f: Filters) {
  const student = actor.role === "STUDENT";
  if (student) {
    check(!f.studentId || f.studentId === actor.id, "Access denied", 403);
    check(!f.departmentId && !f.batchId && !f.classId, "Class filters are restricted", 403);
    if (f.semesterId)
      check(
        (await studentSemesters(actor)).some((s) => String(s._id) === f.semesterId),
        "Semester not assigned",
        404,
      );
  }
  const where: Record<string, unknown> = {};
  if (student || f.studentId) where.studentId = student ? actor.id : f.studentId;
  if (f.subjectId) where.subjectId = f.subjectId;
  if (f.semesterId) where.semesterId = f.semesterId;
  if (f.classId || f.departmentId || f.batchId)
    where.classId = { $in: (await classScope(f)).map((c) => c._id) };
  if (f.examinationId)
    where.offeringId = requireValue(
      await Examination.findById(f.examinationId).select("offeringId").lean(),
    ).offeringId;
  return where;
}
export async function ledger(
  actor: Actor,
  f: Filters,
  slice?: { enrollments: Types.ObjectId[]; exams: Types.ObjectId[] },
): Promise<Ledger> {
  const student = actor.role === "STUDENT",
    where = await enrollmentScope(actor, f);
  if (slice) where._id = { $in: slice.enrollments };
  const enrollments = await Enrollment.find(where).sort("semesterId subjectId studentId").lean();
  const offeringIds = [...new Set(enrollments.map((e) => String(e.offeringId)))],
    enrollmentIds = enrollments.map((e) => e._id);
  const [offerings, exams, marks, results, terms, users, activeClasses] = await Promise.all([
    Offering.find({ _id: { $in: offeringIds } }).lean(),
    Examination.find({ offeringId: { $in: offeringIds }, ...(slice && { _id: { $in: slice.exams } }) })
      .sort("attemptNumber createdAt")
      .lean(),
    Mark.find({ enrollmentId: { $in: enrollmentIds } }).lean(),
    Result.find({ enrollmentId: { $in: enrollmentIds } })
      .sort("attemptNumber")
      .lean(),
    Semester.find({ _id: { $in: enrollments.map((e) => e.semesterId) } })
      .select("semesterNumber academicYear status")
      .lean(),
    student
      ? Promise.resolve([])
      : User.find({ _id: { $in: enrollments.map((e) => e.studentId) } })
          .select("fullName")
          .lean(),
    Classroom.find({ _id: { $in: enrollments.map((e) => e.classId) }, isActive: true }).distinct("_id"),
  ]);
  const offeringMap = new Map(offerings.map((o) => [String(o._id), o])),
    markMap = new Map(marks.map((m) => [`${m.studentId}:${m.examinationId}`, m]));
  const names = new Map(users.map((u) => [String(u._id), u.fullName])),
    termNames = new Map(terms.map((s) => [String(s._id), `S${s.semesterNumber} · ${s.academicYear}`]));
  const byEnrollment = Map.groupBy(results, (r) => String(r.enrollmentId)),
    byOffering = Map.groupBy(exams, (e) => String(e.offeringId));
  const courses: Course[] = [],
    rows: MarkRow[] = [],
    now = new Date();
  const openClasses = new Set(activeClasses.map(String)),
    openTerms = new Set(terms.filter((t) => t.status === "ACTIVE").map((t) => String(t._id)));
  for (const e of enrollments) {
    const offering = requireValue(offeringMap.get(String(e.offeringId))),
      attempts = byEnrollment.get(String(e._id)) ?? [];
    const course: Course = {
      id: String(e._id),
      offeringId: String(e.offeringId),
      studentId: String(e.studentId),
      studentName: student ? actor.fullName : (names.get(String(e.studentId)) ?? ""),
      semesterId: String(e.semesterId),
      classId: String(e.classId),
      subjectId: String(e.subjectId),
      semester: termNames.get(String(e.semesterId)) ?? "",
      policy: plain(offering.policy),
      results: plain<ResultView[]>(attempts),
    };
    courses.push(course);
    for (const exam of byOffering.get(course.offeringId) ?? []) {
      if (f.examinationId && f.examinationId !== String(exam._id)) continue;
      const mark = markMap.get(`${e.studentId}:${exam._id}`),
        status = mark?.submissionStatus ?? "MISSING";
      if (f.status && status !== f.status) continue;
      if (
        !mark &&
        exam.attemptNumber > 1 &&
        ((exam.group === "INTERNAL" && course.policy.calculationRules.carryInternal) ||
          !attempts.some(
            (a) => !a.isOfficial && a.attemptNumber === exam.attemptNumber - 1 && a.resultStatus === "FAIL",
          ))
      )
        continue;
      const closed =
        exam.isLocked ||
        !exam.submissionsEnabled ||
        !openClasses.has(course.classId) ||
        !openTerms.has(course.semesterId) ||
        !!(exam.opensAt && exam.opensAt > now) ||
        !!(exam.deadline && exam.deadline < now);
      rows.push({
        enrollmentId: course.id,
        studentId: course.studentId,
        studentName: course.studentName,
        classId: course.classId,
        subjectId: course.subjectId,
        semesterId: course.semesterId,
        semester: course.semester,
        subject: course.policy.subjectName,
        code: course.policy.subjectCode,
        examinationId: String(exam._id),
        examinationName: exam.examinationName,
        examinationType: exam.examinationType,
        group: exam.group,
        maximumMarks: mark?.maximumMarksSnapshot ?? exam.maximumMarks,
        weightage: exam.weightage,
        allowDecimals: exam.allowDecimals,
        attemptNumber: exam.attemptNumber,
        markId: mark ? String(mark._id) : null,
        marksObtained: mark?.marksObtained ?? null,
        attendanceStatus: mark?.attendanceStatus ?? "PRESENT",
        submissionStatus: status,
        version: mark?.version ?? 0,
        isLocked: mark?.isLocked ?? false,
        examLocked: closed,
        editable:
          !closed &&
          !mark?.isLocked &&
          e.status === "ACTIVE" &&
          (!student || course.classId === actor.classId) &&
          !["SUBMITTED", "VERIFIED"].includes(status),
        deadline: iso(exam.deadline),
        opensAt: iso(exam.opensAt),
        examDate: iso(exam.examDate),
        submittedAt: iso(mark?.submittedAt),
        verifiedAt: iso(mark?.verifiedAt),
        correctionNote: mark?.correctionNote ?? null,
      });
    }
  }
  if (f.q) {
    const q = f.q.toLowerCase();
    return {
      courses,
      rows: rows.filter((r) =>
        [r.subject, r.code, r.examinationName, r.studentName].some((s) => s.toLowerCase().includes(q)),
      ),
    };
  }
  return { courses, rows };
}
export async function pagedMarks(actor: Actor, f: Filters) {
  const scope = await enrollmentScope(actor, f);
  for (const [key, v] of Object.entries(scope)) if (typeof v === "string") scope[key] = new Types.ObjectId(v);
  const pipeline: PipelineStage[] = [
    { $match: scope },
    {
      $lookup: {
        from: "examinations",
        localField: "offeringId",
        foreignField: "offeringId",
        as: "e",
        ...(f.examinationId && { pipeline: [{ $match: { _id: new Types.ObjectId(f.examinationId) } }] }),
      },
    },
    { $unwind: "$e" },
    {
      $lookup: {
        from: "marks",
        let: { student: "$studentId", exam: "$e._id" },
        pipeline: [
          {
            $match: {
              $expr: { $and: [{ $eq: ["$studentId", "$$student"] }, { $eq: ["$examinationId", "$$exam"] }] },
            },
          },
          { $project: { submissionStatus: 1 } },
        ],
        as: "m",
      },
    },
    ...(f.status ? [{ $match: { "m.submissionStatus": f.status } }] : []),
    { $lookup: { from: "offerings", localField: "offeringId", foreignField: "_id", as: "o" } },
    { $unwind: "$o" },
    {
      $lookup: {
        from: "results",
        localField: "_id",
        foreignField: "enrollmentId",
        let: { attempt: "$e.attemptNumber" },
        pipeline: [
          {
            $match: {
              resultStatus: "FAIL",
              isOfficial: false,
              $expr: { $eq: ["$attemptNumber", { $subtract: ["$$attempt", 1] }] },
            },
          },
          { $limit: 1 },
          { $project: { _id: 1 } },
        ],
        as: "eligible",
      },
    },
    {
      $match: {
        $or: [
          { "e.attemptNumber": 1 },
          { "m.0": { $exists: true } },
          {
            "eligible.0": { $exists: true },
            $or: [{ "e.group": "EXTERNAL" }, { "o.policy.calculationRules.carryInternal": false }],
          },
        ],
      },
    },
  ];
  if (f.q) {
    pipeline.push(
      {
        $lookup: {
          from: "users",
          localField: "studentId",
          foreignField: "_id",
          pipeline: [{ $project: { fullName: 1 } }],
          as: "u",
        },
      },
      {
        $match: {
          $or: ["u.fullName", "e.examinationName", "o.policy.subjectName", "o.policy.subjectCode"].map(
            (k) => ({ [k]: literalSearch(f.q!) }),
          ),
        },
      },
    );
  }
  pipeline.push(
    { $project: { _id: 1, exam: "$e._id" } },
    {
      $facet: {
        count: [{ $count: "total" }],
        items: [{ $sort: { _id: 1, exam: 1 } }, { $skip: (f.page - 1) * f.limit }, { $limit: f.limit }],
      },
    },
  );
  const [result] = await Enrollment.aggregate<{
    count: { total: number }[];
    items: { _id: Types.ObjectId; exam: Types.ObjectId }[];
  }>(pipeline);
  const { rows } = await ledger(actor, f, {
    enrollments: result.items.map((x) => x._id),
    exams: result.items.map((x) => x.exam),
  });
  const rowsByKey = new Map(rows.map((r) => [`${r.enrollmentId}:${r.examinationId}`, r]));
  return {
    items: result.items.flatMap((v) => {
      const row = rowsByKey.get(`${v._id}:${v.exam}`);
      return row ? [row] : [];
    }),
    total: result.count[0]?.total ?? 0,
    page: f.page,
    limit: f.limit,
  };
}
export async function anonymousComparison(courses: Course[]) {
  const ids = courses.map((c) => new Types.ObjectId(c.offeringId));
  const groups = await Examination.aggregate<{ _id: Types.ObjectId; average: number }>([
    { $match: { offeringId: { $in: ids }, attemptNumber: 1 } },
    { $lookup: { from: "marks", localField: "_id", foreignField: "examinationId", as: "m" } },
    { $unwind: "$m" },
    {
      $match: {
        "m.submissionStatus": { $in: ["VERIFIED", "SUBMITTED"] },
        "m.attendanceStatus": { $ne: "PENDING" },
      },
    },
    {
      $group: {
        _id: { offering: "$offeringId", student: "$m.studentId" },
        mean: {
          $avg: {
            $multiply: [100, { $divide: [{ $ifNull: ["$m.marksObtained", 0] }, "$m.maximumMarksSnapshot"] }],
          },
        },
      },
    },
    { $group: { _id: "$_id.offering", count: { $sum: 1 }, average: { $avg: "$mean" } } },
    { $match: { count: { $gte: 5 } } },
  ]);
  return new Map(groups.map((g) => [String(g._id), Math.round(g.average * 10) / 10]));
}
export async function profile(actor: Actor) {
  const [user, cls, batch, sem] = await Promise.all([
    User.findById(actor.id).select("fullName username rollNumber registrationNumber goal lastLoginAt").lean(),
    Classroom.findById(actor.classId).select("name").lean(),
    Batch.findById(actor.batchId).select("name").lean(),
    Semester.findById(actor.currentSemesterId).select("semesterNumber").lean(),
  ]);
  return { ...user, className: cls?.name, batchName: batch?.name, semesterNumber: sem?.semesterNumber };
}
