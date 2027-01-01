import { spawnSync } from "node:child_process";
import { sqlite } from "../db/sqlite.mts";
import { importMeasurements } from "../lib/import-measurements.mts";

const container = process.env.DIGEST_TOTEM_CONTAINER;
const owner = process.env.DIGEST_OWNER_ID;
if (!owner || !container || !/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,127}$/.test(container))
  throw new Error("Missing Totem configuration");
const result = spawnSync("python3", ["-B", "scripts/whoop/recent.py"], {
  timeout: 840000,
  maxBuffer: 8 * 1024 * 1024,
  encoding: "utf8",
});
if (result.status !== 0)
  throw new Error("Cannot read Totem. Check the local container and WHOOP connection.");
try {
  importMeasurements(sqlite(), owner, JSON.parse(result.stdout));
} catch {
  throw new Error("Unexpected Totem data. Check the source version.");
}
