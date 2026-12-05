import type { NextAuthOptions } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { consumeLoginCaptcha } from "./captcha";
import { authenticate } from "./security";
import { connect } from "./db";
import { User } from "@/models";
import type { Actor } from "@/types/session";

export async function liveActor(
  id: string | undefined,
  version: number | undefined,
): Promise<Actor | undefined> {
  if (!id || !/^[a-f\d]{24}$/i.test(id) || version == null) return;
  await connect();
  const user = await User.findOne({
    _id: id,
    isActive: true,
    archivedAt: null,
    sessionVersion: version,
  }).lean();
  if (!user) return;
  return {
    id: String(user._id),
    fullName: user.fullName,
    username: user.username,
    role: user.role,
    sessionVersion: user.sessionVersion,
    mustChangePassword: user.mustChangePassword,
    canSkipPasswordChange: user.mustChangePassword && user.canSkipPasswordChange === true,
    classId: user.classId?.toString() ?? null,
    batchId: user.batchId?.toString() ?? null,
    departmentId: user.departmentId?.toString() ?? null,
    currentSemesterId: user.currentSemesterId?.toString() ?? null,
  };
}
export const authOptions: NextAuthOptions = {
  secret: process.env.AUTH_SECRET,
  useSecureCookies: (process.env.NEXTAUTH_URL || process.env.RENDER_EXTERNAL_URL || "").startsWith(
    "https://",
  ),
  session: { strategy: "jwt", maxAge: 8 * 3600 },
  pages: { signIn: "/login", error: "/login" },
  providers: [
    Credentials({
      name: "SemTrack",
      credentials: {
        username: { label: "Username" },
        password: { label: "Password", type: "password" },
        accessCode: { label: "Class access code", type: "password" },
        captchaToken: { label: "Verification token", type: "hidden" },
        captchaAnswer: { label: "Verification answer" },
      },
      async authorize(credentials, req) {
        // Render's ingress appends the source address. Never use a caller-selected first hop.
        const network = process.env.RENDER
          ? String(req.headers?.["x-forwarded-for"] || "")
              .split(",")
              .at(-1)!
              .trim()
          : "local";
        const details = credentials as Record<string, unknown> | undefined;
        if (!(await consumeLoginCaptcha(details?.captchaToken, details?.captchaAnswer))) return null;
        return authenticate(
          details?.username,
          details?.password,
          network,
          details?.accessCode,
        );
      },
    }),
  ],
  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        token.sub = user.id;
        token.sessionVersion = user.sessionVersion;
        token.loginAt = Date.now();
      }
      return token;
    },
    async session({ session, token }) {
      if (typeof token.loginAt === "number" && Date.now() - token.loginAt < 8 * 3600000) {
        session.actor = await liveActor(token.sub, token.sessionVersion);
      }
      return session;
    },
    async redirect({ url }) {
      const base = process.env.NEXTAUTH_URL || process.env.RENDER_EXTERNAL_URL || "http://localhost:3000";
      const destination = new URL(url, base);
      return destination.origin === new URL(base).origin ? destination.href : base;
    },
  },
  logger: {
    error(code) {
      console.error("Authentication service:", code);
    },
    warn(code) {
      console.warn("Authentication configuration:", code);
    },
  },
};
