import { describe, expect, it } from "vitest";
import { validLogin } from "@/lib/session";
import { trustedRequest } from "@/lib/request-policy";

describe("session policy", () => {
  const now = Date.now();
  const token = {
    sub: "a".repeat(24),
    sessionVersion: 1,
    loginId: "b".repeat(32),
    loginAt: now,
    exp: Math.floor(now / 1000) + 3600,
  };
  it("enforces both the JWT expiry and the original eight-hour deadline after a refresh", () => {
    expect(validLogin(token, now)).toBe(true);
    expect(validLogin(token, token.exp * 1000)).toBe(false);
    const refreshed = { ...token, exp: token.exp + 8 * 3600 };
    expect(validLogin(refreshed, now + 8 * 3600000 - 1)).toBe(true);
    expect(validLogin(refreshed, now + 8 * 3600000)).toBe(false);
  });
  it("requires a complete login without accepting future timestamps", () => {
    expect(validLogin({ ...token, loginAt: now + 1 }, now)).toBe(false);
    expect(validLogin({ ...token, loginId: undefined }, now)).toBe(false);
    expect(validLogin({ ...token, sessionVersion: undefined }, now)).toBe(false);
    expect(validLogin({ ...token, sub: undefined }, now)).toBe(false);
  });
  it("uses the configured custom domain for saves even when the hosting URL is different", () => {
    const original = { NEXTAUTH_URL: process.env.NEXTAUTH_URL, RENDER_EXTERNAL_URL: process.env.RENDER_EXTERNAL_URL };
    const custom = "https://workspace.example.org";
    const hosting = "https://service.example.net";
    const save = (origin: string) => new Request(`${custom}/api/admin/accounts`, {
      method: "POST",
      headers: { origin, "x-forwarded-host": new URL(origin).host },
    });
    try {
      process.env.NEXTAUTH_URL = custom;
      process.env.RENDER_EXTERNAL_URL = hosting;
      expect(trustedRequest(save(custom))).toBe(true);
      expect(trustedRequest(save(hosting))).toBe(false);
      expect(trustedRequest(save("https://another.example.org"))).toBe(false);
    } finally {
      for (const [key, value] of Object.entries(original)) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    }
  });
});
