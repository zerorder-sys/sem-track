import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { createRequire } from "node:module";
for (const file of [".env.local", ".env"]) if (existsSync(file)) process.loadEnvFile(file);
process.env.NEXTAUTH_URL ||= process.env.RENDER_EXTERNAL_URL || "http://localhost:3000";
const port = process.env.PORT || "3000";
const require = createRequire(import.meta.url);
const server = spawn(
  process.execPath,
  [require.resolve("next/dist/bin/next"), "start", "--hostname", "0.0.0.0", "--port", port],
  { stdio: "inherit", env: process.env },
);
for (const signal of ["SIGTERM", "SIGINT"]) process.on(signal, () => server.kill(signal));
server.on("exit", (code) => {
  process.exitCode = code ?? 1;
});
