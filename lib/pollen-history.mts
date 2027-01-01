import type { DatabaseSync } from "node:sqlite";
import { measurementBounds } from "./measurement-window.mts";

export const citySource = "pollen_monitor_city";
export const cityUnit = "grains/m³";
export const cityCategories = ["tree", "grass", "weed"] as const;
export type CityDay = {
  date: string;
  tree: number;
  grass: number;
  weed: number;
  hours: number;
  expectedHours: number;
};

export function hoursInDay(date: string) {
  const [, , from, to] = measurementBounds(date, date);
  return (Date.parse(to) - Date.parse(from)) / 3600000;
}

export function cityDays(db: DatabaseSync, user: string, start: string, end: string): CityDay[] {
  const rows = db
    .prepare(
      `SELECT date,
    max(CASE WHEN metric='city_tree_pollen' THEN value END) AS tree,
    max(CASE WHEN metric='city_grass_pollen' THEN value END) AS grass,
    max(CASE WHEN metric='city_weed_pollen' THEN value END) AS weed,
    max(CASE WHEN metric='pollen_hours' THEN value END) AS hours
    FROM measurements WHERE user_id=? AND source=? AND date BETWEEN ? AND ?
    GROUP BY date ORDER BY date`,
    )
    .all(user, citySource, start, end);
  return rows.flatMap((row) => {
    const date = String(row.date);
    if (
      [row.tree, row.grass, row.weed, row.hours].some(
        (v) => v == null || v === "" || !Number.isFinite(Number(v)),
      )
    )
      return [];
    return [
      {
        date,
        tree: Number(row.tree),
        grass: Number(row.grass),
        weed: Number(row.weed),
        hours: Number(row.hours),
        expectedHours: hoursInDay(date),
      },
    ];
  });
}

export function cityCoverage(db: DatabaseSync, user: string) {
  const row = db
    .prepare(
      `SELECT min(date) AS first, max(date) AS last, count(*) AS days
    FROM measurements WHERE user_id=? AND source=? AND metric='pollen_hours'`,
    )
    .get(user, citySource);
  return row?.days ? { first: String(row.first), last: String(row.last), days: Number(row.days) } : null;
}
