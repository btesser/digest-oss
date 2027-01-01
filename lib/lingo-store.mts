import { createHash } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { z } from "zod/v3";
import { journalDate } from "./journal-date.mts";
import { measurementBounds, measurementRangeSql } from "./measurement-window.mts";

export const lingoBatch = z
  .array(
    z.tuple([
      z
        .number()
        .int()
        .min(Date.UTC(2020, 0))
        .refine((value) => value <= Date.now() + 86400000),
      z.number().finite().positive().max(1000),
    ]),
  )
  .min(1)
  .max(5000);

// Keep raw provider IDs and units intact. For visualizations, a first-party
// Lingo record wins over a copy at the same exact instant.
const glucoseWhere = `unit='mg/dL' AND (source='lingo'
  OR (source='apple_health' AND metric IN ('lingo_sensor_glucose','blood_glucose')))`;
const priority = `CASE WHEN source='lingo' THEN 0 WHEN metric='lingo_sensor_glucose' THEN 1 ELSE 2 END`;

export function healthGlucose(
  measurements: { source: string; date: string; metric: string; unit: string; value: number }[],
) {
  const readings = measurements.filter(
    (m) => m.source === "apple_health" && m.metric === "lingo_sensor_glucose",
  );
  if (!readings.length) return [];
  return lingoBatch.parse(
    readings.map((m) => {
      if (!/T.*(Z|[+-]\d\d:\d\d)$/i.test(m.date))
        throw new Error("Lingo readings need a timestamp with a UTC offset.");
      if (m.unit !== "mg/dL" && m.unit !== "mmol/L") throw new Error("Missing Lingo glucose unit.");
      return [Date.parse(m.date), m.unit === "mg/dL" ? m.value : Math.round(m.value * 1801.559) / 100];
    }),
  );
}

export function saveLingo(
  db: DatabaseSync,
  user: string,
  rows: z.infer<typeof lingoBatch>,
  health = false,
  inTransaction = false,
) {
  const insert = db.prepare(`INSERT INTO measurements(id,user_id,date,source,metric,value,unit,imported_at)
    VALUES(?,?,?,?,?,?,'mg/dL',?)
    ON CONFLICT(id) DO UPDATE SET value=excluded.value, imported_at=excluded.imported_at,source=excluded.source,metric=excluded.metric
    WHERE measurements.user_id=excluded.user_id AND (measurements.source=excluded.source OR (measurements.source='apple_health' AND excluded.source='lingo'))
    AND (measurements.value<>excluded.value OR measurements.source<>excluded.source)`);
  const now = new Date().toISOString();
  let changed = 0;
  if (!inTransaction) db.exec("BEGIN IMMEDIATE");
  try {
    for (const [ms, value] of rows) {
      const key = createHash("sha256").update(`${user}|lingo|${ms}|sensor_glucose`).digest("hex");
      changed += Number(
        insert.run(
          key,
          user,
          journalDate(ms),
          health ? "apple_health" : "lingo",
          health ? "lingo_sensor_glucose" : "sensor_glucose",
          String(value),
          now,
        ).changes,
      );
    }
    if (!inTransaction) db.exec("COMMIT");
  } catch (error) {
    if (!inTransaction) db.exec("ROLLBACK");
    throw error;
  }
  return { accepted: rows.length, changed };
}

export function lingoStatus(db: DatabaseSync, user: string) {
  const last = db
    .prepare(
      "SELECT date,value,source FROM measurements WHERE user_id=? AND " +
        glucoseWhere +
        " ORDER BY julianday(date) DESC, " +
        priority +
        ", imported_at DESC, id LIMIT 1",
    )
    .get(user);
  return last ? { date: String(last.date), value: Number(last.value), source: String(last.source) } : null;
}

export function glucoseWindow(
  db: DatabaseSync,
  user: string,
  start: string,
  end: string,
  includePoints = false,
) {
  const rows = db
    .prepare(
      "SELECT date,value FROM measurements WHERE user_id=? AND " +
        glucoseWhere +
        " AND length(date)>10 AND " +
        measurementRangeSql +
        " ORDER BY " +
        priority +
        ", imported_at DESC, id",
    )
    .all(user, ...measurementBounds(start, end));
  const readings = new Map<number, number>();
  for (const row of rows) {
    const time = Date.parse(String(row.date)),
      value = Number(row.value);
    if (Number.isFinite(time) && Number.isFinite(value) && value > 0 && !readings.has(time))
      readings.set(time, value);
  }
  const daily = new Map<string, { samples: number; sum: number; low: number; high: number }>();
  const points = [...readings]
    .sort(([a], [b]) => a - b)
    .map(([time, value]): [string, number] => [journalDate(time), value]);
  for (const [time, value] of points) {
    const day = time.slice(0, 10),
      prior = daily.get(day);
    if (prior) {
      prior.samples++;
      prior.sum += value;
      prior.low = Math.min(prior.low, value);
      prior.high = Math.max(prior.high, value);
    } else daily.set(day, { samples: 1, sum: value, low: value, high: value });
  }
  return {
    unit: "mg/dL",
    daily: [...daily].map(([day, { samples, sum, low, high }]) => ({
      day,
      samples,
      mean: Number((sum / samples).toFixed(1)),
      low,
      high,
    })),
    readings: start === end || includePoints ? points : undefined,
  };
}
