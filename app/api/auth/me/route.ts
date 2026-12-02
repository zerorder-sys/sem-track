import { protectedRoute } from "@/lib/http";
export const GET = (request: Request) => protectedRoute(request, undefined, async (actor) => actor, true);
