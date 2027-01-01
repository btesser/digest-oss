// Only used on the server. Keep the neighborhood out of public client assets.
import type { DatabaseSync } from "node:sqlite";

export const forecastSource = "airmine_local";
export const forecastLocation = process.env.DIGEST_AIRMINE_LABEL || "your area";
export const forecastUrl = process.env.DIGEST_AIRMINE_URL || "";
export const forecastUnit = "forecast /100";

export const species = {
  tree: ["Alder", "Birch", "Hazel", "Cypress", "Oak", "Willow", "Plane", "Elm", "Mountain cedar"],
  grass: ["Grass"],
  weed: ["Mugwort", "Ragweed"],
  mold: ["Alternaria", "Cladosporium"],
} as const;

export type Species = (typeof species)[keyof typeof species][number];
export type Scores = Partial<Record<Species, number>>;
export type Forecast = { date: string; importedAt: string; scores: Scores };
export const speciesNames = Object.values(species).flat();
export function metricFor(name: Species) {
  return (
    name.toLowerCase().replaceAll(" ", "_") +
    (name === "Alternaria" || name === "Cladosporium" ? "_mold" : "_pollen")
  );
}
const names = new Map(speciesNames.map((name) => [metricFor(name), name]));

export function forecasts(db: DatabaseSync, user: string, start: string, end: string) {
  const rows = db
    .prepare(
      `SELECT date, metric, value, imported_at FROM measurements
    WHERE user_id=? AND source=? AND unit=? AND date BETWEEN ? AND ? ORDER BY date, metric`,
    )
    .all(user, forecastSource, forecastUnit, start, end);
  const days = new Map<string, Forecast>();
  for (const row of rows) {
    const name = names.get(String(row.metric));
    if (!name || !/^(?:100|[1-9]?\d)$/.test(String(row.value))) continue;
    const date = String(row.date);
    const day = days.get(date) ?? { date, importedAt: String(row.imported_at), scores: {} as Scores };
    day.scores[name] = Number(row.value);
    days.set(date, day);
  }
  return [...days.values()];
}

export function latestForecast(db: DatabaseSync, user: string) {
  const row = db
    .prepare(
      `SELECT date, imported_at AS importedAt FROM measurements
    WHERE user_id=? AND source=? ORDER BY date DESC LIMIT 1`,
    )
    .get(user, forecastSource);
  return {
    location: forecastLocation,
    url: forecastUrl,
    latestDay: row ? String(row.date) : null,
    importedAt: row ? String(row.importedAt) : null,
  };
}
export type ForecastStatus = ReturnType<typeof latestForecast>;

// Never convert an unreported species to zero, or present a partial group as complete.
export function peaks(scores: Scores) {
  return Object.entries(species).flatMap(([group, members]) => {
    const values = members.map((name) => scores[name]);
    if (!values.every((value) => value !== undefined)) return [];
    return [{ group, score: Math.max(...values) }];
  });
}

export function forecastTrends(days: Forecast[]) {
  return days.flatMap((day) =>
    peaks(day.scores).map(({ group, score }) => ({
      date: day.date,
      source: "airmine",
      metric: group + "_peak",
      value: String(score),
      unit: forecastUnit,
    })),
  );
}
