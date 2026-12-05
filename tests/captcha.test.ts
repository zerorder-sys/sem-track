import { afterEach, describe, expect, it, vi } from "vitest";
import { createLoginCaptcha, verifyLoginCaptcha } from "@/lib/captcha";

process.env.AUTH_SECRET ||= "captcha-test-secret-0123456789abcdef";
function answerFor(challenge: string) {
  const values = challenge.match(/\d+/g)?.map(Number) ?? [];
  expect(values).toHaveLength(2);
  return String(values[0] + values[1]);
}
describe("login captcha", () => {
  afterEach(() => vi.useRealTimers());
  it("accepts only the correct signed answer", () => {
    const { challenge, token } = createLoginCaptcha();
    const answer = answerFor(challenge);
    expect(verifyLoginCaptcha(token, answer)).toBe(true);
    expect(verifyLoginCaptcha(token, String(Number(answer) + 1))).toBe(false);
    expect(verifyLoginCaptcha(token, "not-a-number")).toBe(false);
    expect(verifyLoginCaptcha(token, "")).toBe(false);
    expect(verifyLoginCaptcha(`${token}x`, answer)).toBe(false);
    expect(verifyLoginCaptcha(`${token}.`, answer)).toBe(false);
    expect(verifyLoginCaptcha(token, answer.padStart(4, "0"))).toBe(false);
    const [encoded, signature] = token.split(".");
    const payload = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));
    expect(payload).not.toHaveProperty("answer");
    payload.expiresAt += 60000;
    const changed = Buffer.from(JSON.stringify(payload)).toString("base64url");
    expect(verifyLoginCaptcha(`${changed}.${signature}`, answer)).toBe(false);
  });
  it("rejects an expired challenge", () => {
    vi.useFakeTimers();
    const { challenge, token } = createLoginCaptcha();
    const answer = answerFor(challenge);
    vi.setSystemTime(Date.now() + 5 * 60 * 1000);
    expect(verifyLoginCaptcha(token, answer)).toBe(false);
  });
  it("rejects malformed tokens and missing input", () => {
    expect(verifyLoginCaptcha(undefined, "4")).toBe(false);
    expect(verifyLoginCaptcha("only-one-part", "4")).toBe(false);
    expect(verifyLoginCaptcha("a.b.c", "4")).toBe(false);
    expect(verifyLoginCaptcha("a".repeat(600), "4")).toBe(false);
  });
});
