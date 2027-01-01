export const environmentSource = "open_meteo";
import { createHash } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { z } from "zod/v3";
import {
  fieldKeys,
  feelingKeys,
  lags,
  type Ratings,
  type Slot,
  type Field,
} from "./environment-fields.mts";
import { journalDate } from "./journal-date.mts";
import { hoursInDay } from "./pollen-history.mts";

export const checkSource = "digest_checkin";
export const checkInput = z
  .object({
    day: z
      .string()
      .date()
      .refine((d) => d >= "2020-01-01" && d <= journalDate(Date.now()).slice(0, 10)),
    slot: z.enum(["morning", "evening"]),
    ratings: z.record(
      z.enum(["energy", "mood", "wellbeing", "brain_fog", "headache", "congestion", "nausea"]),
      z.number().int().min(0).max(10),
    ),
  })
  .strict();

export function saveCheck(db: DatabaseSync, user: string, input: unknown) {
  const { day, slot, ratings } = checkInput.parse(input);
  const insert = db.prepare(
    "INSERT INTO measurements(id,user_id,date,source,metric,value,unit,imported_at) VALUES(?,?,?,?,?,?,?,?)",
  );
  const now = new Date().toISOString();
  db.exec("BEGIN IMMEDIATE");
  try {
    db.prepare("DELETE FROM measurements WHERE user_id=? AND date=? AND source=? AND metric GLOB ?").run(
      user,
      day,
      checkSource,
      slot + ".*",
    );
    for (const [key, value] of Object.entries(ratings)) {
      const metric = slot + "." + key;
      const id = createHash("sha256")
        .update(JSON.stringify([user, checkSource, day, metric]))
        .digest("hex");
      insert.run(id, user, day, checkSource, metric, String(value), "/10", now);
    }
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
  return { slot, ratings };
}

export function environmentStatus(db: DatabaseSync, user: string) {
  return db
    .prepare(
      `SELECT min(substr(date,1,10)) AS first,
    max(CASE WHEN metric='pressure_msl' THEN date END) AS weather,
    max(CASE WHEN metric='pm2_5' THEN date END) AS pollution
    FROM measurements WHERE user_id=? AND source=? AND metric IN ('pressure_msl','pm2_5')`,
    )
    .get(user, environmentSource);
}

const hour = 3600000;
const round = (value: number) => Number(value.toFixed(2));
const mean = (v: number[]) => (v.length ? round(v.reduce((a, b) => a + b, 0) / v.length) : null);
const spread = (v: number[]) => (v.length >= 2 ? round(Math.max(...v) - Math.min(...v)) : null);
type Values = Partial<Record<Field, number>>;
type Hour = { date: string; values: Values; changes: Record<number, number | null> };
type Checks = Partial<Record<Slot, Ratings>>;
type Indoor = {
  room_temperature?: number;
  relative_humidity?: number;
  pm25?: number;
  pm25_history?: number;
};

function pair(rows: Hour[], indoor: Map<number, Indoor>, key: keyof Indoor, outdoor: Field) {
  const inside: number[] = [],
    outside: number[] = [];
  for (const row of rows) {
    const room = indoor.get(Date.parse(row.date));
    const a = key === "pm25" ? (room?.pm25_history ?? room?.pm25) : room?.[key],
      b = row.values[outdoor];
    if (a == null || b == null) continue;
    inside.push(a);
    outside.push(b);
  }
  return {
    inside: mean(inside),
    outside: mean(outside),
    hours: inside.length,
    difference: mean(inside.map((v, i) => v - outside[i])),
  };
}

export function environmentDays(
  db: DatabaseSync,
  user: string,
  start: string,
  end: string,
  detail = false,
) {
  const from = new Date(Date.parse(start) - 2 * 86400000).toISOString().slice(0, 10);
  const rows = db
    .prepare(
      `SELECT date,metric,value,source FROM measurements WHERE user_id=?
    AND date>=? AND date<? AND source IN (?,?) ORDER BY date`,
    )
    .all(user, from, end + "T99", environmentSource, checkSource);
  const byTime = new Map<number, Hour>(),
    byDay = new Map<string, Hour[]>(),
    checks = new Map<string, Checks>();
  const dates = new Set<string>();
  for (const row of rows) {
    const date = String(row.date),
      day = date.slice(0, 10),
      metric = String(row.metric),
      value = Number(row.value);
    if (!Number.isFinite(value)) continue;
    if (day >= start) dates.add(day);
    if (row.source === checkSource) {
      const [slot, key] = metric.split(".");
      if (slot !== "morning" && slot !== "evening") continue;
      const check = checks.get(day) ?? {};
      for (const k of feelingKeys) if (k === key) (check[slot] ??= {})[k] = value;
      checks.set(day, check);
      continue;
    }
    const ms = Date.parse(date);
    if (!byTime.has(ms)) byTime.set(ms, { date, values: {}, changes: {} });
    byTime.get(ms)!.values[metric as Field] = value;
  }
  for (const [ms, row] of byTime) {
    const date = row.date.slice(0, 10);
    if (date < start) continue;
    const p = row.values.pressure_msl;
    for (const lag of lags) {
      const prior = byTime.get(ms - lag * hour)?.values.pressure_msl;
      row.changes[lag] = p != null && prior != null ? round(p - prior) : null;
    }
    if (!byDay.has(date)) byDay.set(date, []);
    byDay.get(date)!.push(row);
  }
  // Pool samples within each real hour, keeping both 1 a.m. hours on fall-back days.
  const indoor = new Map<number, Indoor>();
  const room = db
    .prepare(
      `SELECT (unixepoch(date)/3600)*3600000 AS ms,metric,avg(value) AS value
    FROM measurements WHERE user_id=? AND date>=? AND date<? AND
    ((source='govee' AND metric IN ('room_temperature','relative_humidity')) OR
     (source='levoit' AND metric IN ('pm25','pm25_history'))) GROUP BY ms,metric`,
    )
    .all(user, start, end + "T99");
  for (const row of room) {
    const ms = Number(row.ms);
    if (!indoor.has(ms)) indoor.set(ms, {});
    indoor.get(ms)![row.metric as keyof Indoor] = Number(row.value);
  }
  return [...dates].sort().map((day) => {
    const hours = byDay.get(day) ?? [];
    const samples = (key: Field) => hours.flatMap((h) => h.values[key] ?? []);
    const means: Values = {},
      counts: Values = {};
    for (const key of fieldKeys) {
      const values = samples(key);
      counts[key] = values.length;
      if (
        values.length &&
        !["is_day", "weather_code", "wind_direction_10m", "sunshine_duration", "precipitation"].includes(
          key,
        )
      )
        means[key] = mean(values)!;
    }
    const sum = (key: Field, divisor = 1) => {
      const values = samples(key);
      return values.length ? round(values.reduce((a, b) => a + b, 0) / divisor) : null;
    };
    const moves = hours.flatMap((h) => h.changes[6] ?? []);
    return {
      day,
      expected: hoursInDay(day),
      counts,
      means,
      pressureRange: spread(samples("pressure_msl")),
      temperatureRange: spread(samples("temperature_2m")),
      biggest6h: moves.length ? moves.reduce((a, b) => (Math.abs(a) > Math.abs(b) ? a : b)) : null,
      sunshineHours: sum("sunshine_duration", 3600),
      daylightSamples: sum("is_day"),
      precipitationIn: sum("precipitation"),
      matched: {
        temperature: pair(hours, indoor, "room_temperature", "temperature_2m"),
        humidity: pair(hours, indoor, "relative_humidity", "relative_humidity_2m"),
        pm25: pair(hours, indoor, "pm25", "pm2_5"),
      },
      checkins: checks.get(day) ?? ({} as Checks),
      hours: detail ? hours : undefined,
    };
  });
}
export type EnvironmentDay = ReturnType<typeof environmentDays>[number];
