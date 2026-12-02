import { z } from "zod";
import type { ClientSession, Model } from "mongoose";
import {
  Announcement,
  AuditLog,
  Batch,
  Classroom,
  Correction,
  Department,
  Examination,
  Offering,
  Scheme,
  Semester,
  Settings,
  Subject,
  User,
} from "@/models";
import {
  announcementInput,
  batchInput,
  brandingInput,
  classInput,
  departmentInput,
  examInput,
  id,
  offeringInput,
  schemeInput,
  semesterInput,
  subjectInput,
  type Filters,
} from "@/lib/validation";
import { transaction } from "@/lib/db";
import { check, Problem, requireValue } from "@/lib/errors";
import { literalSearch, page, plain } from "@/lib/query";
import type { Actor } from "@/types/session";
import { assignOffering, enrollStudent, validClass } from "./enrollment";
import { record } from "./audit";

const catalog = {
  departments: [Department, departmentInput],
  batches: [Batch, batchInput],
  classes: [Classroom, classInput],
  schemes: [Scheme, schemeInput],
  semesters: [Semester, semesterInput],
  subjects: [Subject, subjectInput],
  examinations: [Examination, examInput],
  announcements: [Announcement, announcementInput],
} as const;
export type Resource = keyof typeof catalog;
export function isResource(key: string): key is Resource {
  return Object.hasOwn(catalog, key);
}
type Content = Record<string, unknown>;
function repository(key: Resource) {
  return catalog[key][0] as unknown as Model<Content>;
}
function inputFields(data: Content, names: string[]) {
  return Object.fromEntries(names.filter((k) => k in data).map((k) => [k, data[k]]));
}
export async function listCatalog(key: Resource, filters: Filters) {
  const schema = catalog[key][1];
  const keys = Object.keys(schema.shape);
  const where: Content = inputFields(
    filters,
    keys.filter((k) => k.endsWith("Id")),
  );
  if (filters.q) {
    const fields = ["name", "code", "academicYear", "examinationName", "title"].filter((k) =>
      keys.includes(k),
    );
    where.$or = fields.map((k) => ({ [k]: literalSearch(filters.q!) }));
  }
  return page(repository(key), where, filters);
}
export async function catalogItem(key: Resource, keyId: string) {
  return requireValue(await repository(key).findById(id.parse(keyId)).lean());
}
export async function options() {
  const [departments, batches, classes, semesters, subjects, schemes, examinations] = await Promise.all([
    Department.find().select("name code isActive").sort("name").lean(),
    Batch.find().select("name curriculumSchemeId isActive").sort("name").lean(),
    Classroom.find().select("name batchId departmentId currentSemesterId isActive").sort("name").lean(),
    Semester.find()
      .select("semesterNumber academicYear batchId curriculumSchemeId status")
      .sort("semesterNumber")
      .lean(),
    Subject.find().select("name code departmentId curriculumSchemeId isActive").sort("code").lean(),
    Scheme.find().select("name version isActive").sort("-version").lean(),
    Examination.find()
      .select("examinationName classId semesterId subjectId attemptNumber")
      .sort("-createdAt")
      .lean(),
  ]);
  return { departments, batches, classes, semesters, subjects, schemes, examinations };
}
async function validateLinks(key: Resource, data: Content, session: ClientSession) {
  for (const [field, model] of [
    ["departmentId", Department],
    ["batchId", Batch],
    ["curriculumSchemeId", Scheme],
  ] as const) {
    if (data[field])
      check(
        await (model as unknown as Model<Content>)
          .exists({ _id: data[field], isActive: true })
          .session(session),
        `Invalid or inactive ${field}`,
      );
  }
  if (key === "classes" && data.currentSemesterId)
    check(
      await Semester.exists({
        _id: data.currentSemesterId,
        batchId: data.batchId,
        status: { $ne: "ARCHIVED" },
      }).session(session),
      "Semester must belong to this batch",
    );
  if (key === "announcements") {
    const audience = announcementInput.shape.audience.parse(data.audience);
    if (audience.classId)
      check(
        await Classroom.exists({
          _id: audience.classId,
          ...(audience.departmentId && { departmentId: audience.departmentId }),
          ...(audience.batchId && { batchId: audience.batchId }),
        }).session(session),
        "Invalid class audience",
      );
    if (audience.departmentId)
      check(await Department.exists({ _id: audience.departmentId }).session(session), "Unknown department");
    if (audience.batchId)
      check(await Batch.exists({ _id: audience.batchId }).session(session), "Unknown batch");
  }
}
export async function saveCatalog(
  actor: Actor,
  key: Resource,
  body: unknown,
  keyId?: string,
  existingSession?: ClientSession,
) {
  const run = async (session: ClientSession) => {
    const repo = repository(key),
      validator = catalog[key][1],
      fields = Object.keys(validator.shape);
    const doc = keyId ? requireValue(await repo.findById(id.parse(keyId)).session(session)) : null;
    const previous = doc ? plain<Content>(doc) : {};
    const change = z.record(z.string(), z.unknown()).parse(body);
    const data: Content = validator.parse({ ...inputFields(previous, fields), ...change });
    await validateLinks(key, data, session);
    if (doc && ["classes", "semesters", "subjects"].includes(key)) {
      for (const field of ["batchId", "departmentId", "curriculumSchemeId", "semesterNumber"]) {
        if (field in data && String(data[field]) !== String(previous[field])) {
          const link = key === "classes" ? "classId" : key === "subjects" ? "subjectId" : "semesterId";
          check(
            !(await Offering.exists({ [link]: keyId }).session(session)) &&
              !(await User.exists({
                [key === "semesters" ? "currentSemesterId" : link]: keyId,
                role: "STUDENT",
              }).session(session)),
            "Academic assignments already exist. Create a new configuration.",
            409,
          );
        }
      }
    }
    if (
      key === "schemes" &&
      doc &&
      Object.keys(change).some(
        (k) => k !== "isActive" && JSON.stringify(data[k]) !== JSON.stringify(previous[k]),
      )
    ) {
      check(data.name === previous.name, "Keep the scheme name when creating a revision");
      const latest = await Scheme.findOne({ name: data.name }).sort("-version").session(session).lean();
      const [revision] = await Scheme.create([{ ...data, version: (latest?.version ?? 0) + 1 }], { session });
      await record(session, actor, "REVISE", "Scheme", revision._id, previous, revision);
      return revision.toObject();
    }
    if (key === "examinations") {
      const exam = examInput.parse(data);
      const offering = requireValue(
        await Offering.findOneAndUpdate(
          { classId: exam.classId, semesterId: exam.semesterId, subjectId: exam.subjectId },
          { $inc: { revision: 1 } },
          { session, new: true },
        ),
        "Assign the subject to this class and semester first",
      );
      const definition = offering.policy.assessmentRules.assessments.find(
        (a) => a.examinationType === exam.examinationType,
      );
      check(
        definition && definition.group === exam.group && definition.weightage === exam.weightage,
        "Use the category, group and contribution from the assigned subject",
      );
      if (!doc && exam.attemptNumber > 1)
        check(
          await Examination.exists({
            offeringId: offering._id,
            attemptNumber: exam.attemptNumber - 1,
          }).session(session),
          "Create attempts in order",
        );
      if (doc) {
        for (const k of ["classId", "subjectId", "semesterId", "examinationType", "attemptNumber"])
          check(String(data[k]) === String(previous[k]), "Examination assignment cannot be changed", 409);
        if (Number(previous.revision) > 0)
          check(
            exam.maximumMarks === previous.maximumMarks && exam.allowDecimals === previous.allowDecimals,
            "Marks already exist; the marking scale is frozen",
            409,
          );
      }
      data.offeringId = offering._id;
    }
    if (key === "announcements" && !doc) data.createdBy = actor.id;
    const saved = doc ? await doc.set(data).save({ session }) : (await repo.create([data], { session }))[0];
    await record(session, actor, keyId ? "UPDATE" : "CREATE", key, String(saved._id), previous, saved);
    return saved.toObject();
  };
  return existingSession ? run(existingSession) : transaction(run);
}
export async function assign(actor: Actor, input: unknown) {
  const data = offeringInput.parse(input);
  return transaction((s) => assignOffering(actor, data, s));
}
export async function promote(actor: Actor, input: unknown) {
  const data = z.strictObject({ classId: id, semesterId: id }).parse(input);
  return transaction(async (session) => {
    const { cls, semester } = await validClass(data.classId, data.semesterId, session);
    check(semester.status === "ACTIVE", "Activate the destination semester first");
    const previous = requireValue(
      await Semester.findById(cls.currentSemesterId).session(session),
      "Set the class's current semester first",
    );
    check(previous.semesterNumber + 1 === semester.semesterNumber, "Select the next semester");
    const students = await User.find({
      classId: cls._id,
      role: "STUDENT",
      currentSemesterId: previous._id,
      isActive: true,
      archivedAt: null,
    }).session(session);
    for (const student of students) {
      student.currentSemesterId = semester._id;
      await student.save({ session });
      await enrollStudent(student._id, cls._id, semester._id, session);
    }
    cls.currentSemesterId = semester._id;
    await cls.save({ session });
    await record(
      session,
      actor,
      "PROMOTE",
      "Class",
      cls._id,
      { semester: previous._id },
      { semester: semester._id, count: students.length },
    );
    return { promoted: students.length };
  });
}
export async function cloneSemester(actor: Actor, from: string, input: unknown) {
  const data = z.strictObject({ classId: id, toClassId: id, semesterId: id }).parse(input);
  return transaction(async (session) => {
    const offerings = await Offering.find({ classId: data.classId, semesterId: id.parse(from) })
      .session(session)
      .lean();
    check(offerings.length, "No subject assignments to clone");
    for (const o of offerings) {
      const dest = await assignOffering(
        actor,
        { classId: data.toClassId, semesterId: data.semesterId, subjectId: String(o.subjectId) },
        session,
      );
      const exams = await Examination.find({ offeringId: o._id, attemptNumber: 1 }).session(session).lean();
      for (const e of exams)
        await Examination.updateOne(
          { offeringId: dest._id, examinationType: e.examinationType },
          {
            examinationName: e.examinationName,
            maximumMarks: e.maximumMarks,
            allowDecimals: e.allowDecimals,
            submissionsEnabled: e.submissionsEnabled,
          },
          { session },
        );
    }
    return { cloned: offerings.length };
  });
}
export async function readSettings() {
  return (
    (await Settings.findOne({ key: "branding" }).select("institutionName appName logo -_id").lean()) ?? {
      institutionName: "Academic workspace",
      appName: process.env.APP_NAME || "SemTrack",
      logo: "",
    }
  );
}
export async function saveSettings(actor: Actor, input: unknown) {
  const data = brandingInput.parse(input);
  return transaction(async (session) => {
    const previous = await Settings.findOne({ key: "branding" }).session(session);
    const saved = await Settings.findOneAndUpdate({ key: "branding" }, data, {
      session,
      upsert: true,
      new: true,
      runValidators: true,
    });
    await record(session, actor, "UPDATE", "Settings", saved._id, previous, data);
    return data;
  });
}
export async function otherList(key: string, f: Filters) {
  if (key === "audit-logs") return page(AuditLog, f.q ? { action: literalSearch(f.q) } : {}, f);
  if (key === "correction-requests")
    return page(Correction, f.studentId ? { studentId: f.studentId } : {}, f);
  if (key === "offerings") return page(Offering, inputFields(f, ["classId", "semesterId", "subjectId"]), f);
  throw new Problem(404, "Resource not found");
}
