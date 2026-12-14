import { z } from "zod";
import type { ClientSession } from "mongoose";
import { User } from "@/models";
import { transaction } from "@/lib/db";
import { check, requireValue } from "@/lib/errors";
import { hashPassword, temporaryPassword } from "@/lib/security";
import { id, password, staffEditInput, staffInput, type Filters } from "@/lib/validation";
import { literalSearch, page } from "@/lib/query";
import type { Actor } from "@/types/session";
import { record } from "./audit";

const staffRoles = { $in: ["ADMIN", "MANAGER"] } as const;
export const staffFields = "fullName username role isActive lastLoginAt createdAt";
type StaffAction = "reset-password" | "revoke" | "archive";

function requireAdministrator(actor: Actor) {
  check(actor.role === "ADMIN", "Only administrators can manage staff accounts", 403);
}

async function activeAdminCount(session: ClientSession, exclude: string) {
  return User.countDocuments({ _id: { $ne: exclude }, role: "ADMIN", isActive: true }).session(session);
}

function preventLastAdminRemoval(
  target: { _id: unknown; role: string; isActive: boolean },
  nextRole: string,
  nextActive: boolean,
  remainingAdmins: number,
) {
  if (target.role !== "ADMIN" || (nextRole === "ADMIN" && nextActive)) return;
  check(remainingAdmins > 0, "At least one active administrator is required");
}

export async function listStaff(actor: Actor, f: Filters) {
  requireAdministrator(actor);
  const where: Record<string, unknown> = { role: staffRoles };
  if (f.q)
    where.$or = ["fullName", "username"].map((key) => ({ [key]: literalSearch(f.q!) }));
  return page(User, where, f, staffFields);
}

export async function createStaff(actor: Actor, input: unknown) {
  requireAdministrator(actor);
  const { initialPassword, ...v } = staffInput.extend({ initialPassword: password.optional() }).parse(input);
  const generated = initialPassword ? undefined : temporaryPassword();
  const hash = await hashPassword(initialPassword ?? generated!);
  return transaction(async (session) => {
    const [user] = await User.create(
      [
        {
          ...v,
          passwordHash: hash,
          mustChangePassword: true,
          canSkipPasswordChange: true,
        },
      ],
      { session },
    );
    await record(session, actor, "CREATE", "User", user._id, null, {
      fullName: v.fullName,
      username: v.username,
      role: v.role,
      isActive: v.isActive,
    });
    return { _id: String(user._id), username: user.username, temporaryPassword: generated };
  });
}

export async function editStaff(actor: Actor, key: string, input: unknown) {
  requireAdministrator(actor);
  const changes = staffEditInput.parse(input);
  return transaction(async (session) => {
    const user = requireValue(
      await User.findOne({ _id: id.parse(key), role: staffRoles }).session(session),
    );
    const nextRole = changes.role ?? user.role,
      nextActive = changes.isActive ?? user.isActive;
    if (String(user._id) === actor.id)
      check(
        nextRole === "ADMIN" && nextActive,
        "You cannot remove your own administrator access",
      );
    const remainingAdmins = await activeAdminCount(session, String(user._id));
    preventLastAdminRemoval(user, nextRole, nextActive, remainingAdmins);
    const previous = { fullName: user.fullName, role: user.role, isActive: user.isActive };
    user.fullName = changes.fullName ?? user.fullName;
    user.role = nextRole;
    user.isActive = nextActive;
    user.archivedAt = nextActive ? undefined : new Date();
    if (nextRole !== previous.role || nextActive !== previous.isActive) user.sessionVersion++;
    await user.save({ session });
    await record(session, actor, "UPDATE", "User", user._id, previous, {
      fullName: user.fullName,
      role: user.role,
      isActive: user.isActive,
    });
    return {
      _id: String(user._id),
      username: user.username,
      role: user.role,
      isActive: user.isActive,
    };
  });
}

export async function staffAction(actor: Actor, key: string, action: StaffAction, input: unknown) {
  requireAdministrator(actor);
  const v = z.strictObject({ password: password.optional() }).parse(input);
  const generated = action === "reset-password" && !v.password ? temporaryPassword() : undefined;
  const hash = action === "reset-password" ? await hashPassword(v.password ?? generated!) : undefined;
  return transaction(async (session) => {
    const user = requireValue(
      await User.findOne({ _id: id.parse(key), role: staffRoles }).session(session),
    );
    if (action === "archive") {
      check(String(user._id) !== actor.id, "You cannot archive your own account");
      const remainingAdmins = await activeAdminCount(session, String(user._id));
      preventLastAdminRemoval(user, user.role, false, remainingAdmins);
      user.isActive = false;
      user.archivedAt = new Date();
    }
    if (hash) {
      user.passwordHash = hash;
      user.mustChangePassword = true;
      user.canSkipPasswordChange = false;
      user.sharedCredential = false;
      user.accessCodeHash = undefined;
      user.accessCodeIssued = false;
      user.suggestPasswordChange = false;
    }
    user.sessionVersion++;
    await user.save({ session });
    await record(session, actor, action.toUpperCase(), "User", user._id);
    return { username: user.username, temporaryPassword: generated, revoked: true };
  });
}
