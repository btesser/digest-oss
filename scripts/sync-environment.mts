import { createHash } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { z } from "zod/v3";
import { sqlite } from "../db/sqlite.mts";
import { fields, fieldKeys, type Field } from "../lib/environment-fields.mts";
import { environmentSource } from "../lib/environment.mts";
import { journalDate } from "../lib/journal-date.mts";
import { measurementBounds } from "../lib/measurement-window.mts";

const hour = 3600000,
  day = 24 * hour;
const air: Field[] = [
  "us_aqi",
  "pm2_5",
  "pm10",
  "ozone",
  "nitrogen_dioxide",
  "sulphur_dioxide",
  "carbon_monoxide",
];
const weather = fieldKeys.filter((key) => !air.includes(key));
const apiUnits: Partial<Record<Field, string>> = {
  wind_speed_10m: "mp/h",
  wind_gusts_10m: "mp/h",
  precipitation: "inch",
  weather_code: "wmo code",
  us_aqi: "USAQI",
};
const isoDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const payload = z.object({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  utc_offset_seconds: z.literal(0),
  hourly_units: z.record(z.string()),
  hourly: z.record(z.array(z.number().finite().nullable()).max(840)),
});
export type Sample = { ms: number; key: Field; value: number };

export function parseHours(input: unknown, keys: Field[], start: number, stop: number): Sample[] {
  const { hourly, hourly_units: units } = payload.parse(input);
  if (units.time !== "unixtime" || !hourly.time?.length) throw new Error("Missing UTC hours");
  for (const key of keys) {
    if (
      units[key]?.normalize("NFKC") !== (apiUnits[key] ?? fields[key][1]).normalize("NFKC") ||
      hourly[key]?.length !== hourly.time.length
    )
      throw new Error("Unexpected series for " + key);
  }
  const samples: Sample[] = [];
  let previous = -Infinity;
  for (const [i, time] of hourly.time.entries()) {
    if (time == null || time % 3600 || time <= previous) throw new Error("Invalid hourly order");
    previous = time;
    const ms = time * 1000;
    if (ms < start || ms >= stop) continue;
    for (const key of keys) {
      const value = hourly[key][i];
      if (value == null) continue;
      if (
        (["relative_humidity_2m", "cloud_cover"].includes(key) && (value < 0 || value > 100)) ||
        (key === "pressure_msl" && (value < 800 || value > 1150)) ||
        (key === "is_day" && value !== 0 && value !== 1) ||
        (air.includes(key) && value < 0)
      )
        throw new Error("Invalid value for " + key);
      samples.push({ ms, key, value });
    }
  }
  if (!samples.length) throw new Error("No data in requested window");
  return samples;
}

export function saveHours(db: DatabaseSync, user: string, samples: Sample[]) {
  const insert = db.prepare(`INSERT INTO measurements(id,user_id,date,source,metric,value,unit,imported_at)
    VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET value=excluded.value, imported_at=excluded.imported_at
    WHERE measurements.user_id=excluded.user_id AND measurements.source=excluded.source
    AND measurements.value<>excluded.value`);
  const imported = new Date().toISOString();
  const dates = new Map<number, string>();
  let changed = 0;
  db.exec("BEGIN IMMEDIATE");
  try {
    for (const { ms, key, value } of samples) {
      if (!dates.has(ms)) dates.set(ms, journalDate(ms));
      const id = createHash("sha256")
        .update(JSON.stringify([user, environmentSource, ms, key]))
        .digest("hex");
      changed += Number(
        insert.run(
          id,
          user,
          dates.get(ms)!,
          environmentSource,
          key,
          String(value),
          fields[key][1],
          imported,
        ).changes,
      );
    }
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
  return changed;
}

// Fetch UTC hours (including both journal 1 a.m. hours in November). Refresh
// recent estimates each run, retry older missing hours and never store future forecasts.
export async function syncEnvironment(db: DatabaseSync, user: string, first: string, now = Date.now()) {
  if (
    !z.string().date().safeParse(first).success ||
    first < "2022-08-01" ||
    first > journalDate(now).slice(0, 10)
  )
    throw new Error("Invalid first journal day");
  const begin = Date.parse(measurementBounds(first, first)[2]);
  const stop = Math.floor(now / hour) * hour + hour;
  const errors: string[] = [];
  let changed = 0;
  for (const keys of [weather, air]) {
    const pollution = keys === air;
    const existing = db
      .prepare(
        `SELECT date,count(*) AS n FROM measurements
      WHERE user_id=? AND source=? AND date>=? AND metric IN (${keys.map(() => "?").join(",")})
      GROUP BY date`,
      )
      .all(user, environmentSource, first, ...keys);
    const complete = new Set(
      existing.filter((r) => Number(r.n) === keys.length).map((r) => Date.parse(String(r.date))),
    );
    let start = Math.ceil(begin / hour) * hour;
    while (start < stop) {
      if (start < stop - 2 * day && complete.has(start)) {
        start += hour;
        continue;
      }
      const archive = !pollution && start < stop - 5 * day;
      const end = Math.min(start + 30 * day, archive ? stop - 5 * day : stop);
      const host = pollution
        ? "air-quality-api.open-meteo.com/v1/air-quality"
        : (archive ? "historical-forecast-api" : "api") + ".open-meteo.com/v1/forecast";
      const params = new URLSearchParams({
        latitude: z.string().min(1).parse(process.env.DIGEST_LATITUDE),
        longitude: z.string().min(1).parse(process.env.DIGEST_LONGITUDE),
        timeformat: "unixtime",
        start_date: isoDay(start),
        end_date: isoDay(end - 1),
        hourly: keys.join(","),
      });
      if (!pollution)
        for (const [key, value] of Object.entries({
          temperature_unit: "fahrenheit",
          wind_speed_unit: "mph",
          precipitation_unit: "inch",
        }))
          params.set(key, value);
      try {
        const response = await fetch("https://" + host + "?" + params, {
          redirect: "error",
          signal: AbortSignal.timeout(30000),
        });
        if (!response.ok) throw new Error("HTTP " + response.status);
        changed += saveHours(db, user, parseHours(await response.json(), keys, start, end));
      } catch (error) {
        errors.push(
          host +
            " " +
            isoDay(start) +
            " " +
            (error instanceof z.ZodError ? "Unexpected response" : (error as Error).message),
        );
      }
      start = end;
    }
  }
  if (errors.length) throw new Error(errors.join(", "));
  return { changed };
}

if (import.meta.main) {
  const user = process.env.DIGEST_OWNER_ID;
  if (!user) throw new Error("Missing journal owner");
  console.log(
    "Environment",
    await syncEnvironment(
      sqlite(),
      user,
      process.argv[2] ?? journalDate(Date.now() - 3 * day).slice(0, 10),
    ),
  );
}
