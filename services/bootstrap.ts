import { initializeIndexes, User } from "@/models";
import { connect, transaction } from "@/lib/db";
import { hashPassword } from "@/lib/security";
import { username, text } from "@/lib/validation";
import { record } from "./audit";
export async function bootstrap() {
  await connect();
  await initializeIndexes();
  // Upgrade untouched first-login accounts. Every previous reset/revocation advanced the session version.
  await User.updateMany(
    {
      canSkipPasswordChange: { $exists: false },
      mustChangePassword: true,
      sessionVersion: 1,
      sharedCredential: { $ne: true },
    },
    { $set: { canSkipPasswordChange: true } },
  );
  if (await User.exists({ role: "ADMIN" })) return false;
  const name = username.parse(process.env.ADMIN_USERNAME);
  const hash = await hashPassword(process.env.ADMIN_INITIAL_PASSWORD || "");
  try {
    return await transaction(async (session) => {
      if (await User.exists({ role: "ADMIN" }).session(session)) return false;
      const [user] = await User.create(
        [
          {
            fullName: text().parse(process.env.ADMIN_NAME || "Administrator"),
            username: name,
            bootstrapKey: "initial",
            passwordHash: hash,
            role: "ADMIN",
            mustChangePassword: true,
            canSkipPasswordChange: true,
          },
        ],
        { session },
      );
      await record(session, null, "BOOTSTRAP", "User", user._id);
      return true;
    });
  } catch (error) {
    if (await User.exists({ role: "ADMIN" })) return false;
    throw error;
  }
}
