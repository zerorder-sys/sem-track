import { existsSync } from "node:fs";
for (const path of [".env.local", ".env"]) if (existsSync(path)) process.loadEnvFile(path);
if (!process.env.NEXTAUTH_URL && process.env.RENDER_EXTERNAL_URL)
  process.env.NEXTAUTH_URL = process.env.RENDER_EXTERNAL_URL;
