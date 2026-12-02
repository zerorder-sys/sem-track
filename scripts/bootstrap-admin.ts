import "./load-env";
import mongoose from "mongoose";
import { bootstrap } from "@/services/bootstrap";
import { provisionCohort } from "@/services/cohort";
bootstrap()
  .then(async (created) => {
    await provisionCohort();
    console.info(created ? "Administrator initialized." : "Administrator already initialized.");
  })
  .catch(() => {
    console.error(
      "Administrator initialization failed. Check replica-set connectivity, indexes and initial credentials.",
    );
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
