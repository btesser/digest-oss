import { createHash } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { z } from "zod/v3";
import { healthGlucose, saveLingo } from "./lingo-store.mts";
import { customSeries } from "./custom-series.mts";

export const measurementBatch = z
  .object({
    measurements: z
      .array(
        z
          .object({
            source: z.union([
              z.enum(["totem_whoop", "apple_health", "renpho", "rythm_health"]),
              z.string().startsWith("custom_"),
            ]),
            source_id: z.string().min(1).max(200),
            date: z.union([z.string().date(), z.string().datetime({ offset: true })]),
            metric: z.string().min(1).max(100),
            value: z.number().finite(),
            unit: z.string().max(40),
          })
          .strict()
          .refine((m) => !m.source.startsWith("custom_") || (
            m.date.length === 10 && m.source_id === m.date &&
            customSeries.some(([source, key, , unit]) =>
              source === m.source && key === m.metric && unit === m.unit)
          ), "Use a registered daily series, its exact unit and the journal date as source_id."),
      )
      .min(1)
      .max(5000),
  })
  .strict()
  .refine(({ measurements }) => {
    const seen = new Set<string>();
    for (const m of measurements) {
      if (!m.source.startsWith("custom_")) continue;
      const key = m.metric + ":" + m.date;
      if (seen.has(key)) return false;
      seen.add(key);
    }
    return true;
  }, "Send one daily summary per custom metric and date.");

export function importMeasurements(db: DatabaseSync, user: string, raw: unknown) {
  const { measurements } = measurementBatch.parse(raw);
  const glucose = healthGlucose(measurements);
  const write = db.prepare(
    "INSERT INTO measurements(id,user_id,date,source,metric,value,unit,imported_at) VALUES (?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET date=excluded.date,value=excluded.value,unit=excluded.unit,imported_at=excluded.imported_at WHERE measurements.user_id=excluded.user_id AND measurements.source=excluded.source",
  );
  const now = new Date().toISOString();
  db.exec("BEGIN IMMEDIATE");
  try {
    if (glucose.length) saveLingo(db, user, glucose, true, true);
    for (const m of measurements) {
      if (m.source === "apple_health" && m.metric === "lingo_sensor_glucose") continue;
      const id = createHash("sha256")
        .update([user, m.source, m.source_id, m.metric].join("|"))
        .digest("hex");
      write.run(id, user, m.date, m.source, m.metric, String(m.value), m.unit, now);
    }
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
  return { saved: measurements.length };
}
