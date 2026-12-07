import "./load-env";
import { readFile } from "node:fs/promises";
import mongoose from "mongoose";
import { ZodError } from "zod";
import { Problem } from "@/lib/errors";
import { importAssessmentSheets } from "@/services/assessment-sheets";

async function main() {
  const [file, mode, ...extra] = process.argv.slice(2);
  if (!file || (mode && mode !== "--apply") || extra.length)
    throw new Problem(400, "Usage: npm run import:assessments -- <private JSON file> [--apply]");
  const input: unknown = JSON.parse(await readFile(file, "utf8"));
  const result = await importAssessmentSheets(input, mode === "--apply");
  console.info(mode === "--apply" ? "Committed:" : "Preview (no writes):", result);
}
main().catch((error: unknown) => {
  const reason = error instanceof Problem ? error.message
    : error instanceof ZodError ? `Invalid sheet data at ${error.issues[0].path.join(".")}`
    : error instanceof Error ? error.name : "Unknown error";
  console.error(`Assessment import did not complete: ${reason}`);
  process.exitCode = 1;
}).finally(() => mongoose.disconnect());
