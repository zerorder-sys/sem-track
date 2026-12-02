import { z } from "zod";
import { body, protectedRoute } from "@/lib/http";
import { password } from "@/lib/validation";
import { changePassword } from "@/services/accounts";
export const POST = (request: Request) =>
  protectedRoute(
    request,
    undefined,
    async (actor) => {
      const v = z
        .strictObject({ currentPassword: z.string().min(1).max(72), newPassword: password })
        .parse(await body(request));
      return changePassword(actor, v.currentPassword, v.newPassword);
    },
    true,
  );
