// Copy this file for a new adapter. Keep credentials and input/output files outside the checkout.
import { readFileSync, writeFileSync } from "node:fs";
import { z } from "zod/v3";
import { measurementBatch } from "../lib/import-measurements.mts";

const dailyTotals = z.array(z.object({
  day: z.string().date(),
  milliliters: z.number().finite().nonnegative(),
}).strict()).min(1).max(5000);

// Map a provider's daily export to the registered series. Never fill gaps with zeros.
export function toBatch(input) {
  const measurements = dailyTotals.parse(input).map(({ day, milliliters }) => ({
    source: "custom_bottle",
    source_id: day,
    date: day,
    metric: "custom_bottle_water",
    value: milliliters,
    unit: "mL",
  }));
  return measurementBatch.parse({ measurements });
}

if (import.meta.main) {
  const [, , input, output] = process.argv;
  try {
    if (!input || !output) throw new Error();
    const batch = toBatch(JSON.parse(readFileSync(input, "utf8")));
    writeFileSync(output, JSON.stringify(batch, null, 2) + "\n", { flag: "wx", mode: 0o600 });
    console.log("Validated", batch.measurements.length, "daily readings. Nothing imported yet.");
  } catch {
    console.error("Conversion failed. Check the input format and use a new output path. See docs/integrations.md.");
    process.exitCode = 1;
  }
}
