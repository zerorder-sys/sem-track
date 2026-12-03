import { createLoginCaptcha } from "@/lib/captcha";
import { success } from "@/lib/http";

export const dynamic = "force-dynamic";

export function GET() {
  return success(createLoginCaptcha());
}
