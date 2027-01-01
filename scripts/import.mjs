import { readFileSync } from "node:fs";
import { sqlite } from "../db/sqlite.mts";
import { importMeasurements } from "../lib/import-measurements.mts";
import { airBatch, importAir } from "../lib/air.mts";
import { importSymptoms, symptomBatch } from "../lib/foodmarble-symptoms.mts";
import { breathBatch, importBreaths } from "../lib/foodmarble.mts";
import { parseLingo } from "../lib/lingo-csv.mts";
import { saveLingo } from "../lib/lingo-store.mts";

const [, , kind, path] = process.argv;
const owner = process.env.DIGEST_OWNER_ID;
const db = sqlite();
const text = readFileSync(path, "utf8");
if (!owner) throw new Error("Missing owner");
if (kind === "lingo") {
  const result = parseLingo(text);
  if (result.ambiguous) throw new Error("Use the in-app preview to confirm ambiguous times.");
  saveLingo(db, owner, result.readings);
} else {
  const batch = JSON.parse(text);
  switch (kind) {
    case "air":
      importAir(db, owner, airBatch.parse(batch));
      break;
    case "foodmarble":
      if (batch.checkins) importSymptoms(db, owner, symptomBatch.parse(batch));
      else importBreaths(db, owner, breathBatch.parse(batch));
      break;
    case "measurements":
      importMeasurements(db, owner, batch);
      break;
    default:
      throw new Error("Unknown file type");
  }
}
