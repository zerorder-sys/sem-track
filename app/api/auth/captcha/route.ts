import { createLoginCaptcha } from "@/lib/captcha";
import { failure, success } from "@/lib/http";

export const dynamic = "force-dynamic";

export function GET() {
  try {
    return success(createLoginCaptcha());
  } catch (error) {
    return failure(error);
  }
}
