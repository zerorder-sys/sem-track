import { z } from "zod";
import type { ClientSession } from "mongoose";
import { Enrollment, User } from "@/models";
import { transaction } from "@/lib/db";
import { checkPreviousPassword, hashPassword, temporaryPassword } from "@/lib/security";
import { check, requireValue } from "@/lib/errors";
import { id, password, studentInput, type Filters } from "@/lib/validation";
import { literalSearch, page, plain } from "@/lib/query";
import type { Actor } from "@/types/session";
import { enrollStudent, validClass } from "./enrollment";
import { record } from "./audit";
type Student = z.infer<typeof studentInput>;
export const studentFields =
  "fullName username role rollNumber registrationNumber departmentId batchId classId currentSemesterId isActive archivedAt lastLoginAt createdAt updatedAt";
export async function listStudents(f: Filters) {
  const where: Record<string, unknown> = { role: "STUDENT" };
  for (const field of ["departmentId", "classId", "batchId", "studentId", "semesterId"] as const)
    if (f[field])
      where[field === "studentId" ? "_id" : field === "semesterId" ? "currentSemesterId" : field] = f[field];
  if (f.q)
    where.$or = ["fullName", "username", "rollNumber", "registrationNumber"].map((k) => ({
      [k]: literalSearch(f.q!),
    }));
  return page(
    User,
    where,
    f,
    studentFields,
    f.sort === "rollNumber" ? { rollNumber: 1, _id: 1 } : undefined,
  );
}
async function placement(v: Student, session: ClientSession) {
  const { cls } = await validClass(v.classId, v.currentSemesterId, session);
  check(
    String(cls.departmentId) === v.departmentId && String(cls.batchId) === v.batchId,
    "Class, department and batch do not match",
  );
}
export async function insertStudent(actor: Actor, v: Student, hash: string, session: ClientSession) {
  await placement(v, session);
  const [student] = await User.create(
    [{ ...v, passwordHash: hash, role: "STUDENT", mustChangePassword: true, canSkipPasswordChange: true }],
    { session },
  );
  await enrollStudent(student._id, v.classId, v.currentSemesterId, session);
  await record(session, actor, "CREATE", "User", student._id, null, v);
  return { _id: String(student._id), username: v.username };
}
export async function createStudent(actor: Actor, input: unknown) {
  const { initialPassword, ...v } = studentInput
    .extend({ initialPassword: password.optional() })
    .parse(input);
  const generated = initialPassword ? undefined : temporaryPassword(),
    hash = await hashPassword(initialPassword ?? generated!);
  const user = await transaction((s) => insertStudent(actor, v, hash, s));
  return { ...user, temporaryPassword: generated };
}
export async function editStudent(actor: Actor, key: string, input: unknown) {
  const changes = z.record(z.string(), z.unknown()).parse(input);
  return transaction(async (session) => {
    const user = requireValue(await User.findOne({ _id: id.parse(key), role: "STUDENT" }).session(session));
    check(!user.archivedAt, "Archived accounts cannot be edited", 409);
    const previous = plain<Record<string, unknown>>(user);
    const allowed = Object.fromEntries(
      Object.keys(studentInput.shape)
        .filter((k) => previous[k] != null)
        .map((k) => [k, previous[k]]),
    );
    const v = studentInput.parse({ ...allowed, ...changes });
    const reassigned = (["classId", "batchId", "departmentId", "currentSemesterId"] as const).some(
      (k) => String(user[k]) !== v[k],
    );
    if (reassigned) await placement(v, session);
    if (String(user.classId) !== v.classId)
      await Enrollment.updateMany(
        { studentId: user._id, status: "ACTIVE" },
        { status: "HISTORICAL" },
        { session },
      );
    user.set(v);
    if (!v.registrationNumber && Object.hasOwn(changes, "registrationNumber"))
      user.registrationNumber = undefined;
    user.sessionVersion++;
    await user.save({ session });
    if (reassigned) await enrollStudent(user._id, v.classId, v.currentSemesterId, session);
    await record(session, actor, "UPDATE", "User", user._id, previous, user);
    return { _id: String(user._id), role: user.role, ...v };
  });
}
export async function accountAction(
  actor: Actor,
  key: string,
  action: "reset-password" | "revoke" | "archive",
  input: unknown,
) {
  const v = z.strictObject({ password: password.optional() }).parse(input);
  const generated = action === "reset-password" && !v.password ? temporaryPassword() : undefined;
  const hash = action === "reset-password" ? await hashPassword(v.password ?? generated!) : undefined;
  return transaction(async (session) => {
    const user = requireValue(await User.findOne({ _id: id.parse(key), role: "STUDENT" }).session(session));
    if (hash) {
      user.passwordHash = hash;
      user.mustChangePassword = true;
      user.canSkipPasswordChange = false;
      user.sharedCredential = false;
      user.accessCodeHash = undefined;
      user.accessCodeIssued = false;
      user.suggestPasswordChange = false;
    }
    if (action === "archive") {
      user.archivedAt = new Date();
      user.isActive = false;
    }
    user.sessionVersion++;
    await user.save({ session });
    await record(session, actor, action.toUpperCase(), "User", user._id);
    return { username: user.username, temporaryPassword: generated, revoked: true };
  });
}
export async function changePassword(actor: Actor, previous: string, next: string) {
  const user = requireValue(
    await User.findOne({ _id: actor.id, sessionVersion: actor.sessionVersion, isActive: true }).select(
      "+passwordHash",
    ),
  );
  await checkPreviousPassword(actor.id, previous, next, user.passwordHash);
  const hash = await hashPassword(next);
  return transaction(async (session) => {
    const result = await User.updateOne(
      { _id: actor.id, isActive: true, sessionVersion: actor.sessionVersion },
      {
        $set: {
          passwordHash: hash,
          mustChangePassword: false,
          canSkipPasswordChange: false,
          sharedCredential: false,
          accessCodeIssued: false,
          suggestPasswordChange: false,
        },
        $unset: { accessCodeHash: 1 },
        $inc: { sessionVersion: 1 },
      },
      { session },
    );
    check(result.modifiedCount, "Session expired; sign in again", 401);
    await record(session, actor, "CHANGE_PASSWORD", "User", user._id);
    return { signInRequired: true };
  });
}
export async function skipPasswordChange(actor: Actor) {
  return transaction(async (session) => {
    const result = await User.updateOne(
      {
        _id: actor.id,
        sessionVersion: actor.sessionVersion,
        isActive: true,
        archivedAt: null,
        mustChangePassword: true,
        canSkipPasswordChange: true,
      },
      { $set: { mustChangePassword: false, canSkipPasswordChange: false, suggestPasswordChange: false } },
      { session },
    );
    check(result.modifiedCount, "Password setup cannot be skipped. Refresh the page to continue.", 403);
    await record(session, actor, "SKIP_PASSWORD_CHANGE", "User", actor.id);
    return { skipped: true };
  });
}
