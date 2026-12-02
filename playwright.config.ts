import { defineConfig } from "@playwright/test";
import { randomBytes } from "node:crypto";
process.env.SEMTRACK_E2E_KEY ||= randomBytes(32).toString("hex");
export default defineConfig({
  testDir: "tests/e2e",
  testMatch: "**/*.spec.ts",
  workers: 1,
  timeout: 65000,
  use: {
    baseURL: "http://127.0.0.1:3198",
    channel: process.env.PLAYWRIGHT_CHANNEL || undefined,
    trace: "off",
  },
  webServer: {
    command: "node --import tsx tests/e2e/server.ts",
    url: "http://127.0.0.1:3198/api/health",
    reuseExistingServer: false,
    timeout: 120000,
  },
});
