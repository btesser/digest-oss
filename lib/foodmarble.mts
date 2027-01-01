import { journalDate } from "./journal-date.mts";
import { createHash } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { z } from "zod/v3";

const score = z.number().finite().min(0).max(10);
const ppm = z.number().finite().nonnegative().nullable().optional();
export const breathBatch = z
  .object({
    readings: z
      .array(
        z
          .object({
            ms: z
              .number()
              .int()
              .min(Date.UTC(2010, 0))
              .refine((ms) => ms <= Date.now() + 86400000),
            fermentation: score,
            hydrogen: score.nullable(),
            methane: score.nullable(),
            hydrogen_ppm: ppm,
            methane_ppm: ppm,
          })
          .strict(),
      )
      .max(500),
  })
  .strict()
  .refine(({ readings }) => new Set(readings.map((r) => r.ms)).size === readings.length);

export function importBreaths(db: DatabaseSync, owner: string, batch: z.infer<typeof breathBatch>) {
  const insert = db.prepare(`INSERT INTO measurements
    (id, user_id, date, source, metric, value, unit, imported_at)
    VALUES (?, ?, ?, 'foodmarble', ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET value=excluded.value, imported_at=excluded.imported_at
    WHERE measurements.user_id=excluded.user_id AND measurements.source='foodmarble'
    AND measurements.value<>excluded.value`);
  const imported = new Date().toISOString();
  let changed = 0;
  db.exec("BEGIN IMMEDIATE");
  try {
    for (const reading of batch.readings) {
      const date = journalDate(reading.ms);
      for (const name of ["fermentation", "hydrogen", "methane", "hydrogen_ppm", "methane_ppm"] as const) {
        const value = reading[name];
        if (value == null) continue;
        const gas = name.endsWith("_ppm");
        const metric = gas ? name : name + "_score";
        const id = createHash("sha256").update(`${owner}|foodmarble|${reading.ms}|${metric}`).digest("hex");
        changed += Number(
          insert.run(id, owner, date, metric, String(value), gas ? "ppm" : "score (0-10)", imported)
            .changes,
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
