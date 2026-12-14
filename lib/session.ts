import type { JWT } from "next-auth/jwt";

export const sessionSeconds = 8 * 60 * 60;
export const secureCookies = (process.env.NEXTAUTH_URL || process.env.RENDER_EXTERNAL_URL || "").startsWith(
  "https://",
);
export const sessionCookie = secureCookies ? "__Host-semtrack.session" : "semtrack.session";

type Login = JWT & { sub: string; sessionVersion: number; loginAt: number; loginId: string };

// Auth.js can refresh exp. The original sign-in time never moves.
export function validLogin(token: JWT | null, now = Date.now()): token is Login {
  return (
    !!token &&
    typeof token.sub === "string" &&
    /^[a-f\d]{24}$/i.test(token.sub) &&
    typeof token.sessionVersion === "number" &&
    Number.isSafeInteger(token.sessionVersion) &&
    token.sessionVersion > 0 &&
    typeof token.loginId === "string" &&
    /^[a-f\d]{32}$/.test(token.loginId) &&
    typeof token.exp === "number" &&
    Number.isSafeInteger(token.exp) &&
    token.exp * 1000 > now &&
    typeof token.loginAt === "number" &&
    Number.isSafeInteger(token.loginAt) &&
    token.loginAt <= now &&
    now - token.loginAt < sessionSeconds * 1000
  );
}
