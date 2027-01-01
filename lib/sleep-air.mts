import type { DatabaseSync } from "node:sqlite";
import { journalDate } from "./journal-date.mts";

const minute = 60000;
const airKeys = ["room_temperature", "relative_humidity", "pm25", "fan_speed", "purifier_power"] as const;
type AirKey = (typeof airKeys)[number];
type Reading = { date: string; metric: AirKey | "pm25_history"; value: string; source: string };
type Summary = { mean: number; low: number; high: number; samples: number; coverage: number };
export type Night = {
  day: string;
  start: string;
  end: string;
  minutes: number;
  efficiency: number | null;
  performance: number | null;
  air: Partial<Record<AirKey, Summary>>;
};

function summarize(rows: Reading[], start: number, end: number) {
  const air: Night["air"] = {};
  for (const key of airKeys) {
    const govee = key === "room_temperature" || key === "relative_humidity";
    const history = key === "pm25" && rows.some((r) => r.metric === "pm25_history");
    const samples = rows.filter(
      (r) =>
        r.metric === (history ? "pm25_history" : key) &&
        r.source === (govee ? "govee" : "levoit") &&
        r.value.trim() &&
        Number.isFinite(Number(r.value)),
    );
    if (!samples.length) continue;
    const values = samples.map((r) => Number(r.value));
    // A burst of measurements cannot fill a gap elsewhere in the night.
    const interval = (govee ? 1 : history || key === "fan_speed" ? 15 : 10) * minute;
    const slots = new Set(samples.map((s) => Math.floor((Date.parse(s.date) - start) / interval)));
    air[key] = {
      mean: Number((values.reduce((a, b) => a + b, 0) / values.length).toFixed(2)),
      low: Math.min(...values),
      high: Math.max(...values),
      samples: values.length,
      coverage: Math.min(100, Math.round((100 * slots.size) / Math.ceil((end - start) / interval))),
    };
  }
  return air;
}

export function sleepNights(db: DatabaseSync, owner: string, from: string, to: string): Night[] {
  const sessions = db
    .prepare(
      `SELECT date,metric,value,unit FROM measurements
    WHERE user_id=? AND source='totem_whoop'
    AND metric IN ('sleep_start','sleep_asleep','sleep_performance','sleep_efficiency')
    ORDER BY imported_at`,
    )
    .all(owner);
  const grouped = new Map<number, Record<string, number>>();
  for (const row of sessions) {
    const end = Date.parse(String(row.date)),
      metric = String(row.metric),
      value = Number(row.value);
    if (!Number.isFinite(end) || !Number.isFinite(value) || !String(row.value).trim()) continue;
    if (row.unit !== (metric === "sleep_start" ? "epoch_ms" : metric === "sleep_asleep" ? "ms" : "%"))
      continue;
    if (!grouped.has(end)) grouped.set(end, {});
    grouped.get(end)![metric] = value;
  }
  const lookup = db.prepare(`SELECT source,metric,date,value FROM measurements
    WHERE user_id=? AND source IN ('govee','levoit') AND date>=? AND date<?
    AND metric IN ('room_temperature','relative_humidity','pm25','pm25_history','fan_speed','purifier_power')
    AND julianday(date)>=julianday(?) AND julianday(date)<julianday(?)`);
  const nights = new Map<string, Night>();
  for (const [end, m] of grouped) {
    const start = m.sleep_start,
      asleep = m.sleep_asleep;
    if (
      !Number.isSafeInteger(start) ||
      start < Date.UTC(2020, 0) ||
      !(asleep > 0) ||
      end <= start ||
      end - start > 24 * 60 * minute ||
      asleep > end - start + minute
    )
      continue;
    const stop = journalDate(end),
      day = stop.slice(0, 10),
      begin = journalDate(start);
    if (day < from || day > to) continue;
    const minutes = Math.round(asleep / minute);
    if ((nights.get(day)?.minutes ?? 0) >= minutes) continue;
    const rows = lookup.all(owner, begin.slice(0, 10), day + "T99", begin, stop) as unknown as Reading[];
    const pct = (n: number) => (n >= 0 && n <= 100 ? n : null);
    nights.set(day, {
      day,
      start: begin,
      end: stop,
      minutes,
      efficiency: pct(m.sleep_efficiency),
      performance: pct(m.sleep_performance),
      air: summarize(rows, start, end),
    });
  }
  return [...nights.values()].sort((a, b) => b.end.localeCompare(a.end));
}
