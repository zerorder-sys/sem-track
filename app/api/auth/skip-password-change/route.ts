import { z } from "zod";
import { body, protectedRoute } from "@/lib/http";
import { skipPasswordChange } from "@/services/accounts";

export const POST = (request: Request) =>
  protectedRoute(
    request,
    undefined,
    async (actor) => {
      z.strictObject({ skip: z.literal(true) }).parse(await body(request));
      return skipPasswordChange(actor);
    },
    true,
  );
