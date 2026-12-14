import { NextRequest, NextResponse } from "next/server";
import { getToken } from "next-auth/jwt";
import { apiError, privateHeaders, trustedRequest } from "@/lib/request-policy";
import { sessionCookie, validLogin } from "@/lib/session";

// Only readiness and the sign-in protocol can run without an existing session.
const publicApi = new Set([
  "GET /api/health",
  "GET /api/auth/captcha",
  "GET /api/auth/csrf",
  "GET /api/auth/providers",
  "GET /api/auth/session",
  "GET /api/auth/signin",
  "GET /api/auth/signout",
  "GET /api/auth/error",
  "POST /api/auth/callback/credentials",
  "POST /api/auth/signout",
]);

export async function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname;
  const api = path.startsWith("/api/");
  const workspace = path.startsWith("/w/");
  if (api && !trustedRequest(request)) return apiError(403, "Invalid request origin");
  const method = request.method === "HEAD" ? "GET" : request.method;
  if (workspace || (api && !publicApi.has(`${method} ${path}`))) {
    // Early rejection only. Pages and API handlers recheck the live account and permissions.
    const token = request.cookies.has(sessionCookie)
      ? await getToken({ req: request, secret: process.env.AUTH_SECRET, cookieName: sessionCookie })
      : null;
    if (workspace && (!validLogin(token) || !token.workspace || token.workspace !== path.split("/")[2]))
      return new Response("Not found", { status: 404, headers: privateHeaders });
    if (!validLogin(token)) return apiError(401, "Sign in to continue");
  }
  const nonce = btoa(crypto.randomUUID());
  const development = process.env.NODE_ENV === "development";
  const policy = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${development ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data:",
    "font-src 'self'",
    `connect-src 'self'${development ? " ws: wss:" : ""}`,
    "worker-src 'self'",
    "frame-ancestors 'none'",
    "base-uri 'none'",
    "object-src 'none'",
    "form-action 'self'",
  ].join("; ");
  const headers = new Headers(request.headers);
  headers.set("Content-Security-Policy", policy);
  const response = NextResponse.next({ request: { headers } });
  response.headers.set("Content-Security-Policy", policy);
  response.headers.set("Cache-Control", privateHeaders["Cache-Control"]);
  return response;
}
export const config = {
  matcher: ["/((?!_next/static|_next/image|icons/|manifest.webmanifest|offline.html|sw.js|favicon.ico).*)"],
};
