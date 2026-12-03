import mongoose from "mongoose";
import { ZodError } from "zod";
import { origin } from "./env";
import { Problem, check } from "./errors";
import { authorize, currentActor } from "./permissions";
import type { Actor, Role } from "@/types/session";

export const privateHeaders = {
  "Cache-Control": "private, no-store, max-age=0",
  "X-Content-Type-Options": "nosniff",
};
export function success(data: unknown, status = 200) {
  return Response.json({ success: true, data }, { status, headers: privateHeaders });
}
export function failure(err: unknown) {
  let status = 500,
    message = "The request could not be completed";
  if (err instanceof Problem) {
    status = err.status;
    message = err.message;
  } else if (err instanceof ZodError) {
    status = 422;
    message = err.issues
      .map((i) => `${i.path.join(".") || "Input"}: ${i.message}`)
      .slice(0, 6)
      .join("; ");
  } else if (err instanceof mongoose.mongo.MongoServerError && err.code === 11000) {
    status = 409;
    message = "A matching record already exists";
  } else if (err instanceof mongoose.Error.ValidationError || err instanceof mongoose.Error.CastError) {
    status = 422;
    message = "Invalid field value";
  } else {
    console.error("Request failed:", err instanceof Error ? err.name : "UnexpectedError");
  }
  return Response.json(
    { success: false, error: { code: status, message } },
    { status, headers: privateHeaders },
  );
}
export async function body(request: Request): Promise<unknown> {
  check(
    request.headers.get("content-type")?.split(";")[0] === "application/json",
    "Use application/json",
    415,
  );
  const reader = request.body?.getReader();
  check(reader, "Request body is required", 400);
  const chunks: Uint8Array[] = [];
  let length = 0;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    length += value.length;
    if (length > 512000) {
      await reader.cancel();
      throw new Problem(413, "Request is too large");
    }
    chunks.push(value);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new Problem(400, "Invalid JSON");
  }
}
export async function protectedRoute(
  request: Request,
  role: Role | Role[] | undefined,
  fn: (actor: Actor) => Promise<unknown>,
  allowChange = false,
) {
  try {
    if (request.method !== "GET")
      check(request.headers.get("origin") === origin(), "Invalid request origin", 403);
    const actor = authorize(await currentActor(), role, allowChange);
    const data = await fn(actor);
    return data instanceof Response ? data : success(data);
  } catch (err) {
    return failure(err);
  }
}
