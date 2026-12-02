import { z } from "zod";

export function origin() {
  const value =
    process.env.NEXTAUTH_URL ||
    process.env.RENDER_EXTERNAL_URL ||
    (process.env.NODE_ENV !== "production" ? "http://localhost:3000" : "");
  return new URL(value).origin;
}
export function environment() {
  const env = z
    .object({
      MONGODB_URI: z.string().regex(/^mongodb(?:\+srv)?:\/\/.+/),
      AUTH_SECRET: z.string().min(32),
      AUTH_TRUST_HOST: z.literal("true"),
      APP_TIMEZONE: z.literal("Asia/Kolkata").default("Asia/Kolkata"),
      ENABLE_DEMO_DATA: z.enum(["false", "true"]).default("false"),
    })
    .safeParse(process.env);
  if (!env.success)
    throw new Error(
      "Missing or invalid runtime configuration: " + env.error.issues.map((x) => x.path.join(".")).join(", "),
    );
  const url = new URL(origin());
  if (url.protocol !== "https:" && !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname))
    throw new Error("Use HTTPS for the application origin");
  if (
    process.env.NODE_ENV === "production" &&
    !/^(mongodb\+srv:\/\/|mongodb:\/\/(localhost|127\.0\.0\.1)[:/])/.test(env.data.MONGODB_URI) &&
    !/[?&](tls|ssl)=true(?:&|$)/i.test(env.data.MONGODB_URI)
  )
    throw new Error("Remote database connections require TLS");
  if (
    /[?&](?:tls=false|ssl=false|tlsInsecure=true|tlsAllowInvalid(?:Certificates|Hostnames)=true)(?:&|$)/i.test(
      env.data.MONGODB_URI,
    )
  )
    throw new Error("Insecure database TLS options are not allowed");
  return env.data;
}
