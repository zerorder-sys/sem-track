import "./load-env";
import { mkdir, open, unlink } from "node:fs/promises";
import path from "node:path";
import mongoose from "mongoose";
import { bootstrap } from "@/services/bootstrap";
import { provisionCohort } from "@/services/cohort";
import { csvCell } from "@/lib/security";

// Credential values must be reproduced exactly; do not add spreadsheet-safety prefixes here.
const credentialCell = (value: unknown) => `"${String(value ?? "").replaceAll('"', '""')}"`;

async function main() {
  process.env.AUTHORIZED_COHORT_FILE = process.argv[2] || ".private/cohort.csv";
  const output = path.resolve(".private/student-logins.csv");
  await mkdir(path.dirname(output), { recursive: true });
  // Reserve the private output before creating accounts; never replace an existing credential file.
  const file = await open(output, "wx", 0o600);
  let imported = false;
  try {
    await bootstrap();
    const result = await provisionCohort({ individualPasswords: true });
    if (!result) {
      console.info("Cohort already initialized; existing accounts were preserved.");
      return;
    }
    imported = true;
    await file.writeFile(
      "fullName,username,temporaryPassword\r\n" +
        result.credentials
          .map((c) =>
            [csvCell(c.fullName), csvCell(c.username), credentialCell(c.temporaryPassword)].join(","),
          )
          .join("\r\n") +
        "\r\n",
      "utf8",
    );
    await file.sync();
    console.info(`Imported ${result.created} students and configured S1–S8.`);
    console.info("Private login details saved to .private/student-logins.csv.");
  } finally {
    await file.close();
    if (!imported) await unlink(output);
  }
}

main()
  .catch((error: unknown) => {
    console.error(
      error && typeof error === "object" && "code" in error && error.code === "EEXIST"
        ? "The private login file already exists. It was not overwritten."
        : "Cohort import failed. Check the roster, database connection and private output path.",
    );
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
