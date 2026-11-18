/** Runs one price-collection pass. Usage: npm run worker */
import "dotenv/config";
import { closeDb, getDb } from "../src/lib/db";
import { runWorker } from "../src/server/jobs/worker";

runWorker(getDb())
  .then((s) => console.log("Worker pass:", s))
  .catch((e) => {
    console.error("Worker failed:", e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(closeDb);
