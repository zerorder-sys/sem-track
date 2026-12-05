import { createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { mongo } from "mongoose";
import { connect } from "./db";
import { Throttle } from "@/models";

const lifetimeMs = 5 * 60 * 1000;
const maximumTokenLength = 512;
type Payload = { digest: string; expiresAt: number; nonce: string };

function secret() {
  const value = process.env.AUTH_SECRET;
  if (!value || value.length < 32) throw new Error("AUTH_SECRET is not configured");
  return value;
}
function sign(encoded: string) {
  return createHmac("sha256", secret()).update(`login-captcha:${encoded}`).digest("base64url");
}
function equal(actual: string, expected: string) {
  const actualBytes = Buffer.from(actual),
    expectedBytes = Buffer.from(expected);
  return actualBytes.length === expectedBytes.length && timingSafeEqual(actualBytes, expectedBytes);
}
export function createLoginCaptcha() {
  const left = randomInt(2, 10),
    right = randomInt(2, 10),
    nonce = randomBytes(18).toString("base64url");
  const payload: Payload = {
    digest: sign(`answer:${nonce}:${left + right}`),
    expiresAt: Date.now() + lifetimeMs,
    nonce,
  };
  const encoded = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return {
    challenge: `What is ${left} + ${right}?`,
    token: `${encoded}.${sign(`token:${encoded}`)}`,
    expiresAt: payload.expiresAt,
  };
}
function readCaptcha(token: unknown): Payload | null {
  if (typeof token !== "string" || token.length > maximumTokenLength) return null;
  const parts = token.split("."),
    [encoded, provided] = parts;
  if (parts.length !== 2 || !encoded || !/^[A-Za-z0-9_-]{43}$/.test(provided)) return null;
  if (!equal(provided, sign(`token:${encoded}`))) return null;
  let payload: Payload;
  try {
    payload = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as Payload;
  } catch {
    return null;
  }
  if (
    !payload ||
    typeof payload.digest !== "string" ||
    !/^[A-Za-z0-9_-]{43}$/.test(payload.digest) ||
    !Number.isInteger(payload.expiresAt) ||
    typeof payload.nonce !== "string" ||
    !/^[A-Za-z0-9_-]{24}$/.test(payload.nonce)
  )
    return null;
  const now = Date.now();
  if (payload.expiresAt <= now || payload.expiresAt > now + lifetimeMs) return null;
  return payload;
}
function matchesAnswer(payload: Payload, answer: unknown) {
  if (typeof answer !== "string" || !/^\d{1,3}$/.test(answer.trim())) return false;
  return equal(payload.digest, sign(`answer:${payload.nonce}:${Number(answer.trim())}`));
}
export function verifyLoginCaptcha(token: unknown, answer: unknown) {
  const payload = readCaptcha(token);
  return !!payload && matchesAnswer(payload, answer);
}
export async function consumeLoginCaptcha(token: unknown, answer: unknown) {
  const payload = readCaptcha(token);
  if (!payload) return false;
  await connect();
  try {
    // The unique key makes a challenge single-use across all server instances.
    // The existing TTL index removes it after expiration, including failed answers.
    await Throttle.create({
      key: `captcha:${payload.nonce}`,
      count: 1,
      expiresAt: new Date(payload.expiresAt),
    });
  } catch (error) {
    if (error instanceof mongo.MongoServerError && error.code === 11000) return false;
    throw error;
  }
  return matchesAnswer(payload, answer);
}
