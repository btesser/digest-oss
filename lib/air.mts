import { createHash } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { z } from "zod/v3";
import { journalDate } from "./journal-date.mts";

const ms = z
  .number()
  .int()
  .min(Date.UTC(2020, 0))
  .refine((n) => n <= Date.now() + 300000);
const percent = z.number().min(0).max(100);
const sample = z.union([
  z
    .object({
      source: z.literal("govee"),
      ms,
      room_temperature: z.number().min(-100).max(200),
      relative_humidity: percent,
      battery: percent.optional(),
    })
    .strict(),
  z
    .object({
      source: z.literal("levoit"),
      ms,
      purifier_power: z.union([z.literal(0), z.literal(100)]),
      pm25: z.number().min(0).max(5000).optional(),
      filter_life: percent.optional(),
    })
    .strict(),
  z
    .object({
      source: z.literal("levoit"),
      ms,
      pm25_history: z.number().min(0).max(5000),
      fan_speed: z.number().int().min(0).max(10).optional(),
    })
    .strict(),
  z
    .object({ source: z.literal("levoit"), ms, runtime_minutes: z.number().int().min(0).max(1500) })
    .strict(),
]);
export const airBatch = z.object({ readings: z.array(sample).max(200) }).strict();
const units: Record<string, string> = {
  pm25_history: "µg/m³",
  fan_speed: "level",
  runtime_minutes: "min",
  room_temperature: "°F",
  relative_humidity: "%",
  battery: "%",
  pm25: "µg/m³",
  filter_life: "%",
  purifier_power: "%",
};

export function importAir(db: DatabaseSync, owner: string, batch: z.infer<typeof airBatch>) {
  const insert = db.prepare(`INSERT INTO measurements
    (id,user_id,date,source,metric,value,unit,imported_at)
    VALUES (?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET value=excluded.value, imported_at=excluded.imported_at
    WHERE measurements.user_id=excluded.user_id AND measurements.source=excluded.source
    AND measurements.value<>excluded.value`);
  const imported = new Date().toISOString();
  let changed = 0;
  db.exec("BEGIN IMMEDIATE");
  try {
    for (const { source, ms, ...metrics } of batch.readings) {
      const date = "runtime_minutes" in metrics ? journalDate(ms).slice(0, 10) : journalDate(ms);
      for (const [metric, value] of Object.entries(metrics)) {
        const id = createHash("sha256")
          .update(JSON.stringify([owner, source, metric === "runtime_minutes" ? date : ms, metric]))
          .digest("hex");
        changed += Number(
          insert.run(id, owner, date, source, metric, String(value), units[metric], imported).changes,
        );
      }
    }
    db.exec("COMMIT");
    return { accepted: batch.readings.length, changed };
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

// Air timestamps are always written by journalDate with a journal date prefix.
export function airDays(db: DatabaseSync, owner: string, start: string, end: string) {
  const rows = db
    .prepare(
      `SELECT source,substr(date,1,10) AS date,metric,unit,
    CAST(round(avg(value),2) AS TEXT) AS value,count(*) AS samples,
    min(CAST(value AS REAL)) AS low,max(CAST(value AS REAL)) AS high
    FROM measurements WHERE user_id=? AND source IN ('govee','levoit') AND date>=? AND date<?
    GROUP BY source,substr(date,1,10),metric,unit ORDER BY date,source,metric`,
    )
    .all(owner, start, end + "T99");
  // The history trace and live polls overlap. Prefer the regular trace for each day.
  const history = new Set(rows.filter((r) => r.metric === "pm25_history").map((r) => r.date));
  return rows
    .filter((r) => r.metric !== "pm25" || !history.has(r.date))
    .map((r) => (r.metric === "pm25_history" ? { ...r, metric: "pm25" } : r));
}
