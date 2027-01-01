import { createHash } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { z } from "zod/v3";
import { sqlite } from "../db/sqlite.mts";
import { journalDate } from "../lib/journal-date.mts";
import { measurementBounds } from "../lib/measurement-window.mts";
import { cityCategories, citySource, cityUnit, hoursInDay, type CityDay } from "../lib/pollen-history.mts";

const city = process.env.DIGEST_POLLEN_CITY ?? "";
const concentration = z.number().finite().nonnegative();
const responseSchema = z.object({
  aggregate: z.literal("none"),
  cities: z.tuple([z.literal(city)]),
  from: z.string().datetime(),
  to: z.string().datetime(),
  rows: z
    .array(
      z.object({
        city: z.literal(city),
        timezone: z.literal(process.env.NEXT_PUBLIC_DIGEST_TIMEZONE || "UTC"),
        periodStart: z.string().datetime(),
        tree: concentration,
        grass: concentration,
        weed: concentration,
      }),
    )
    .max(2500),
});
const shift = (date: string, days: number) =>
  new Date(Date.parse(date) + days * 86400000).toISOString().slice(0, 10);

// Pollen Monitor's daily summaries use UTC. Use distinct hourly instants instead,
// including both 1 a.m. hours on the day the journal clocks roll back.
export function summarizeCity(input: unknown, start: string, end: string): CityDay[] {
  const [, , from, to] = measurementBounds(start, end);
  const data = responseSchema.parse(input);
  if (Date.parse(data.from) !== Date.parse(from) || Date.parse(data.to) !== Date.parse(to)) {
    throw new Error("Unexpected archive window");
  }
  const seen = new Set<number>();
  const days = new Map<string, CityDay>();
  for (const row of data.rows) {
    const ms = Date.parse(row.periodStart);
    const date = journalDate(ms).slice(0, 10);
    if (ms % 3600000 !== 0 || seen.has(ms) || date < start || date > end)
      throw new Error("Invalid archive hour");
    seen.add(ms);
    const day = days.get(date) ?? {
      date,
      tree: 0,
      grass: 0,
      weed: 0,
      hours: 0,
      expectedHours: hoursInDay(date),
    };
    for (const key of cityCategories) day[key] += row[key];
    day.hours++;
    days.set(date, day);
  }
  for (const day of days.values()) {
    for (const key of cityCategories) day[key] = Number((day[key] / day.hours).toFixed(2));
  }
  return [...days.values()].sort((a, b) => a.date.localeCompare(b.date));
}

export function saveCity(db: DatabaseSync, user: string, days: CityDay[]) {
  const insert = db.prepare(`INSERT INTO measurements(id,user_id,date,source,metric,value,unit,imported_at)
    VALUES (?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET value=excluded.value, imported_at=excluded.imported_at
    WHERE measurements.user_id=excluded.user_id AND measurements.source=excluded.source
    AND measurements.value<>excluded.value`);
  const previous = db.prepare(`SELECT value FROM measurements WHERE user_id=? AND date=?
    AND source=? AND metric='pollen_hours'`);
  const importedAt = new Date().toISOString();
  let changed = 0;
  db.exec("BEGIN IMMEDIATE");
  try {
    for (const day of days) {
      if (Number(previous.get(user, day.date, citySource)?.value ?? 0) > day.hours) continue;
      const write = (metric: string, value: number, unit: string) => {
        const id = createHash("sha256")
          .update(JSON.stringify([user, citySource, day.date, metric]))
          .digest("hex");
        changed += Number(
          insert.run(id, user, day.date, citySource, metric, String(value), unit, importedAt).changes,
        );
      };
      for (const key of cityCategories) write("city_" + key + "_pollen", day[key], cityUnit);
      write("pollen_hours", day.hours, "hours");
    }
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
  return changed;
}

export async function syncCity(db: DatabaseSync, user: string, first: string, now = Date.now()) {
  const yesterday = shift(journalDate(now).slice(0, 10), -1);
  if (!z.string().date().safeParse(first).success || first < "2020-01-01" || first > yesterday) {
    throw new Error("Expected a past start date in YYYY-MM-DD format");
  }
  // Start with the first missing/incomplete day. Recheck the last three days for late data.
  const previous = new Map(
    db
      .prepare(
        `SELECT date,value FROM measurements WHERE user_id=? AND source=?
    AND metric='pollen_hours' AND date>=?`,
      )
      .all(user, citySource, first)
      .map((r) => [String(r.date), Number(r.value)]),
  );
  let start = first;
  while (start < shift(yesterday, -2) && previous.get(start) === hoursInDay(start)) start = shift(start, 1);
  let importedDays = 0,
    changed = 0,
    partial = 0,
    missing = 0;
  while (start <= yesterday) {
    const end = [shift(start, 89), yesterday].sort()[0];
    const [, , from, to] = measurementBounds(start, end);
    const url = new URL("https://www.pollenmonitor.dev/api/pollen-range");
    url.search = new URLSearchParams({ city, from, to, limit: "2500" }).toString();
    const response = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(45000) });
    if (!response.ok) throw new Error("Pollen archive HTTP " + response.status);
    const days = summarizeCity(await response.json(), start, end);
    if (!days.length) throw new Error("Pollen archive returned no hourly estimates");
    changed += saveCity(db, user, days);
    importedDays += days.length;
    partial += days.filter((day) => day.hours < day.expectedHours).length;
    missing += (Date.parse(end) - Date.parse(start)) / 86400000 + 1 - days.length;
    start = shift(end, 1);
  }
  return { importedDays, partial, missing, changed };
}

if (import.meta.main) {
  try {
    const user = process.env.DIGEST_OWNER_ID;
    if (!user || !city) throw new Error("Missing journal owner");
    console.log(
      "City pollen history",
      await syncCity(sqlite(), user, process.argv[2] ?? shift(journalDate(Date.now()).slice(0, 10), -7)),
    );
  } catch (error) {
    console.error(
      "Pollen history sync failed.",
      error instanceof z.ZodError ? "Unexpected archive format" : (error as Error).message,
    );
    process.exitCode = 1;
  }
}
