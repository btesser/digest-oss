import { createHash } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { z } from "zod/v3";
import { healthGlucose, saveLingo } from "./lingo-store.mts";

const batch = z
  .object({
    measurements: z
      .array(
        z
          .object({
            source: z.enum(["totem_whoop", "apple_health", "renpho", "rythm_health"]),
            source_id: z.string().min(1).max(200),
            date: z.union([z.string().date(), z.string().datetime({ offset: true })]),
            metric: z.string().min(1).max(100),
            value: z.number().finite(),
            unit: z.string().max(40),
          })
          .strict(),
      )
      .min(1)
      .max(5000),
  })
  .strict();

export function importMeasurements(db: DatabaseSync, user: string, raw: unknown) {
  const { measurements } = batch.parse(raw);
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
