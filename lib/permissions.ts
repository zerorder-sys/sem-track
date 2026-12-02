import { cache } from "react";
import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { authOptions } from "./auth";
import { Problem } from "./errors";
import type { Actor, Role } from "@/types/session";

export const currentActor = cache(async () => (await getServerSession(authOptions))?.actor);
export function authorize(actor: Actor | undefined, role?: Role, allowChange = false) {
  if (!actor) throw new Problem(401, "Sign in to continue");
  if (role && actor.role !== role) throw new Problem(403, "Access denied");
  if (actor.mustChangePassword && !allowChange)
    throw new Problem(403, "Change your temporary password first");
  return actor;
}
export async function pageActor(role?: Role, allowChange = false) {
  const actor = await currentActor();
  if (!actor) redirect("/login");
  if (actor.mustChangePassword && !allowChange) redirect("/change-password");
  if (role && actor.role !== role) redirect(`/${actor.role.toLowerCase()}/dashboard`);
  return actor;
}
