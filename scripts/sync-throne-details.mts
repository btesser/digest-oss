import { readFileSync } from "node:fs";
import { sqlite } from "../db/sqlite.mts";
import { collectDetails } from "../lib/throne-details.mts";

try {
  const token = readFileSync(process.env.DIGEST_THRONE_TOKEN_FILE ?? "", "utf8").trim();
  const counts = await collectDetails(sqlite(), process.env.DIGEST_OWNER_ID ?? "", token);
  console.log("Throne session details", counts);
  if (counts.skipped) process.exitCode = 1;
} catch (error) {
  console.error(
    error instanceof Error && /^Throne detail HTTP \d{3}$/.test(error.message)
      ? error.message
      : "Throne detail import failed. Remaining visits will retry.",
  );
  process.exitCode = 1;
}
