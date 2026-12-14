import { origin } from "./env";

export const privateHeaders = {
  "Cache-Control": "private, no-store, max-age=0",
  "X-Content-Type-Options": "nosniff",
};

export function apiError(status: number, message: string) {
  return Response.json(
    { success: false, error: { code: status, message } },
    { status, headers: privateHeaders },
  );
}

export function trustedRequest(request: Request) {
  const site = request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin" && site !== "none") return false;
  const source = request.headers.get("origin");
  if (source !== null) return source === origin();
  return request.method === "GET" || request.method === "HEAD";
}
