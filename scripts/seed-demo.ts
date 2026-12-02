import "./load-env";
import mongoose from "mongoose";
import { connect } from "@/lib/db";
import { seedDemo } from "@/services/demo";
connect()
  .then(seedDemo)
  .then(() =>
    console.info(
      "Synthetic dataset ready. Use the administrator's reset-password action to issue individual demo credentials.",
    ),
  )
  .catch(() => {
    console.error(
      "Seed failed: enable demo data in a non-production database and bootstrap an administrator first.",
    );
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
