/** Fail a running Node service with incomplete configuration, without requiring Atlas at build time. */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs" && process.env.NEXT_PHASE !== "phase-production-build") {
    const { environment } = await import("./lib/env");
    environment();
  }
}
