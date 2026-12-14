import type { ClientSession, Types } from "mongoose";
import { AuditLog } from "@/models";
import type { Actor } from "@/types/session";

const sensitive = /password|credential|accessCode|bootstrap|token|secret|cookie|authorization|loginIds?|sessionVersion|^logo$/i;
function clean(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(clean);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value)
        .filter(([k]) => !sensitive.test(k))
        .map(([k, v]) => [k, clean(v)]),
    );
  }
  return value;
}
export async function record(
  session: ClientSession,
  actor: Pick<Actor, "id"> | null,
  action: string,
  entityType: string,
  entityId: string | Types.ObjectId,
  previous?: unknown,
  next?: unknown,
  reason?: string,
) {
  const safe = (v: unknown) => (v == null ? null : clean(JSON.parse(JSON.stringify(v))));
  await AuditLog.create(
    [
      {
        actorId: actor?.id,
        action,
        entityType,
        entityId,
        previousValue: safe(previous),
        newValue: safe(next),
        reason,
      },
    ],
    { session },
  );
}
