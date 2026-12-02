import { createHmac } from "node:crypto";
export function fixturePassword(label: string) {
  return createHmac("sha256", process.env.SEMTRACK_E2E_KEY!).update(label).digest("base64url");
}
