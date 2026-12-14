import { createHmac, randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import { Throttle, User } from "@/models";
import { connect } from "./db";
import { username, password } from "./validation";
import { check } from "./errors";

export function temporaryPassword() {
  const value = randomBytes(18).toString("base64url");
  // Keep the first character spreadsheet-safe so credential CSV exports stay exact.
  return /^[A-Za-z0-9]/.test(value) ? value : `A${value.slice(1)}`;
}
export function hashPassword(value: string) {
  return bcrypt.hash(password.parse(value), 12);
}
const windowMs = 15 * 60 * 1000;
async function quota(identity: string, maximum: number) {
  const bucket = Math.floor(Date.now() / windowMs);
  const key = createHmac("sha256", process.env.AUTH_SECRET!).update(`${identity}:${bucket}`).digest("hex");
  const update = { $inc: { count: 1 }, $setOnInsert: { expiresAt: new Date((bucket + 1) * windowMs) } };
  const counter = await Throttle.findOneAndUpdate({ key }, update, { upsert: true, new: true }).catch(
    async (error) => {
      if (error.code !== 11000) throw error;
      return Throttle.findOneAndUpdate({ key }, { $inc: { count: 1 } }, { new: true });
    },
  );
  return !!counter && counter.count <= maximum;
}
let dummy: Promise<string> | undefined;
export async function authenticate(name: unknown, secret: unknown, network: string, accessCode?: unknown) {
  await connect();
  if (!(await quota(`network:${network}`, 120))) return null;
  const parsed = username.safeParse(name);
  if (!parsed.success || typeof secret !== "string" || !secret || Buffer.byteLength(secret) > 72) return null;
  if (!(await quota(`account:${parsed.data}`, 20))) return null;
  const user = await User.findOne({ username: parsed.data }).select("+passwordHash +accessCodeHash");
  dummy ??= bcrypt.hash(temporaryPassword(), 12);
  const matches = await bcrypt.compare(secret, user?.passwordHash ?? (await dummy));
  if (!user || !matches || !user.isActive || user.archivedAt) return null;
  if (
    user.sharedCredential &&
    (!user.accessCodeHash ||
      typeof accessCode !== "string" ||
      accessCode.length > 64 ||
      !(await bcrypt.compare(accessCode, user.accessCodeHash)))
  )
    return null;
  const loginId = randomBytes(16).toString("hex");
  const updated = await User.updateOne(
    { _id: user._id, isActive: true, archivedAt: null, sessionVersion: user.sessionVersion },
    {
      $set: { lastLoginAt: new Date() },
      // Bound the per-account list even when browsers close without signing out.
      $push: { loginIds: { $each: [loginId], $slice: -10 } },
    },
  );
  if (!updated.matchedCount) return null;
  return {
    id: user.id as string,
    sessionVersion: user.sessionVersion,
    loginId,
    // The navigation slug is independent of the session identifier and grants no access.
    workspace: user.role === "STUDENT" ? undefined : randomBytes(16).toString("hex"),
  };
}
export async function checkPreviousPassword(userId: string, previous: string, next: string, hash: string) {
  check(await quota(`change:${userId}`, 12), "Try again later", 429);
  check(await bcrypt.compare(previous, hash), "Current password is incorrect", 400);
  check(!(await bcrypt.compare(next, hash)), "Choose a different password");
}
export function csvCell(value: unknown) {
  let s = value == null ? "" : String(value);
  if (/^[\s\ufeff]*[=+\-@＝＋－＠]|^[\t\r\n]/u.test(s)) s = "'" + s;
  return `"${s.replaceAll('"', '""')}"`;
}
