import { createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";

const lifetimeMs = 5 * 60 * 1000;
const maximumTokenLength = 512;
type Payload = { answer: number; expiresAt: number; nonce: string };

function secret() {
  const value = process.env.AUTH_SECRET;
  if (!value || value.length < 32) throw new Error("AUTH_SECRET is not configured");
  return value;
}
function sign(encoded: string) {
  return createHmac("sha256", secret()).update(`login-captcha:${encoded}`).digest("base64url");
}
export function createLoginCaptcha() {
  const left = randomInt(2, 10),
    right = randomInt(2, 10);
  const payload: Payload = {
    answer: left + right,
    expiresAt: Date.now() + lifetimeMs,
    nonce: randomBytes(9).toString("base64url"),
  };
  const encoded = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return { challenge: `What is ${left} + ${right}?`, token: `${encoded}.${sign(encoded)}` };
}
export function verifyLoginCaptcha(token: unknown, answer: unknown) {
  if (typeof token !== "string" || token.length > maximumTokenLength) return false;
  if (typeof answer !== "string" || !/^\d{1,3}$/.test(answer.trim())) return false;
  const [encoded, provided, extra] = token.split(".");
  if (!encoded || !provided || extra) return false;
  const expected = sign(encoded),
    actualBytes = Buffer.from(provided),
    expectedBytes = Buffer.from(expected);
  if (actualBytes.length !== expectedBytes.length || !timingSafeEqual(actualBytes, expectedBytes))
    return false;
  let payload: Payload;
  try {
    payload = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as Payload;
  } catch {
    return false;
  }
  if (
    !payload ||
    !Number.isInteger(payload.answer) ||
    !Number.isInteger(payload.expiresAt) ||
    typeof payload.nonce !== "string" ||
    payload.nonce.length < 8
  )
    return false;
  const now = Date.now();
  if (payload.expiresAt < now || payload.expiresAt > now + lifetimeMs) return false;
  return Number(answer.trim()) === payload.answer;
}
