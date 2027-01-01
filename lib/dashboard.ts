import { observations, type Exposure, type Rating } from "./sensitivities";
import { healthSignals, signals, type MealResponse, type Peptide } from "./health-signals";
import { series, whoopMetrics, trendRows, type GlucoseDay, type Measure } from "./connected-trends.mts";
import { dailyNutrition } from "./daily-nutrition";
import { feelingKeys, feelings } from "./environment-fields.mts";
import type { EnvironmentDay } from "./environment.mts";
import { dateKey, type JournalEntry } from "./journal";
import { journalTrends } from "./journal-trends";
import { macroKeys } from "./meal";
import { nutrientDefinitions, nutrientKeys, type NutrientKey } from "./nutrients";
import type { ThroneObservation } from "./throne-store.mts";

export type Macro = (typeof macroKeys)[number];
export const colors: Record<Macro, string> = {
  calories: "#377661",
  protein_g: "#5576ac",
  carbs_g: "#cc793d",
  fat_g: "#9063a2",
  fiber_g: "#218688",
};
export type Metric = { key: string; label: string; unit: string; group: string };
export const metrics: Metric[] = [
  ...nutrientKeys.map((key) => ({
    key,
    label: key === "calories" ? "Calories" : key === "carbs_g" ? "Carbs" : nutrientDefinitions[key].label,
    unit: nutrientDefinitions[key].unit,
    group: "Nutrition",
  })),
  { key: "meals", label: "Meals & snacks", unit: "logged", group: "Journal" },
  { key: "enzymes", label: "Enzymes", unit: "capsules", group: "Journal" },
  { key: "stools", label: "Bowel movements", unit: "logged", group: "Journal" },
  { key: "severity", label: "Peak symptom", unit: "/10", group: "Journal" },
  { key: "glucose", label: "Mean glucose", unit: "mg/dL", group: "Connected" },
  { key: "hydrogen_ppm", label: "Hydrogen", unit: "ppm", group: "Connected" },
  { key: "methane_ppm", label: "Methane", unit: "ppm", group: "Connected" },
  ...signals.map(([key, label, unit, group]) => ({ key, label, unit, group })),
  ...whoopMetrics.map(([key, label, unit, group]) => ({ key, label, unit, group })),
  ...series
    .filter(
      ([source, key]) =>
        source !== "totem_whoop" &&
        !["battery", "filter_life", "purifier_power", "runtime_minutes", "fan_speed"].includes(key),
    )
    .map(([, key, label, unit]) => ({ key, label, unit, group: "Connected" })),
  ...feelingKeys.map((key) => ({ key, label: feelings[key], unit: "/10", group: "Check-ins" })),
];
export const metricByKey = Object.fromEntries(metrics.map((m) => [m.key, m]));
export type DashboardDay = {
  foodNames?: Record<string, string>;
  day: string;
  values: Record<string, number | undefined>;
  incomplete: string[];
  responses?: MealResponse[];
  peptides?: Peptide[];
  foods: { name: string; amounts: Partial<Record<NutrientKey, number>> }[];
  supplementSources?: { name: string; amounts: Partial<Record<NutrientKey, number>>; supplement: true }[];
  exposures?: Exposure[];
  ratings?: Rating[];
  unresolved?: boolean;
  energy?: { low: number; high: number };
};
export function numbers(values: (number | undefined)[]) {
  return values.filter((value): value is number => Number.isFinite(value));
}
export function mean(values: number[]) {
  return values.length ? values.reduce((a, b) => a + b, 0) / values.length : undefined;
}

export function dashboardDays(
  entries: JournalEntry[],
  sessions: ThroneObservation[],
  end: string,
  connected: {
    metrics: Measure[];
    daily: GlucoseDay[];
    environment: EnvironmentDay[];
    points?: [string, number][];
    foodNames?: Record<string, string>;
    peptideName?: Parameters<typeof healthSignals>[4];
  },
): DashboardDay[] {
  const { days } = journalTrends(entries, end, 90, sessions);
  const readings = trendRows(
    connected.metrics,
    days.map((d) => d.day),
    connected.daily,
  );
  const checks = new Map(connected.environment.map((d) => [d.day, d.checkins]));
  const health = healthSignals(
    entries,
    sessions,
    connected.metrics,
    connected.points ?? [],
    connected.peptideName,
  );
  const glucose = new Map(connected.daily.map((d) => [d.day, d]));
  const groups = Map.groupBy(entries, (e) => dateKey(e.occurredAt));
  return days.map(({ day, meals, stools, peakSeverity }, i) => {
    const group = groups.get(day) ?? [];
    const values: DashboardDay["values"] = {
      meals: meals || undefined,
      stools: stools || undefined,
      severity: peakSeverity ?? undefined,
    };
    const enzymeCounts = numbers(
      group
        .filter(
          (e) =>
            e.kind === "meal" &&
            e.details.enzymeConfirmed &&
            ["confirmed", "partial"].includes(e.details.meal?.consumption ?? ""),
        )
        .map((e) => e.details.enzymeCount ?? undefined),
    );
    if (enzymeCounts.length) values.enzymes = enzymeCounts.reduce((a, b) => a + b, 0);
    const incomplete: string[] = [];
    const foods = new Map<string, DashboardDay["foods"][number]>();
    const supplements = new Map<string, NonNullable<DashboardDay["supplementSources"]>[number]>();
    const nutrition = dailyNutrition(group, day, entries);
    const emptyMeal = group.some(
      (e) =>
        e.kind === "meal" &&
        e.details.meal?.components.length === 0 &&
        ["confirmed", "partial"].includes(e.details.meal.consumption),
    );
    for (const row of nutrition.rows) {
      if (!row.total) continue;
      values[row.nutrient] = row.total.value;
      for (const item of row.contributions) {
        const name = item.name.trim();
        const id = name.toLowerCase();
        const isFood = item.source === "food";
        const amounts = (isFood ? foods : supplements).get(id)?.amounts ?? {};
        amounts[row.nutrient] = (amounts[row.nutrient] ?? 0) + item.amount.value;
        if (isFood) foods.set(id, { name, amounts });
        else supplements.set(id, { name, amounts, supplement: true });
      }
      if (row.unknownFoodComponents || emptyMeal) incomplete.push(row.nutrient);
    }
    for (const [key, value] of Object.entries(readings[i])) {
      if (typeof value === "number" && Number.isFinite(value)) values[key] = value;
    }
    const ratings = checks.get(day);
    for (const key of feelingKeys)
      values[key] = mean(numbers([ratings?.morning?.[key], ratings?.evening?.[key]]));
    const detail = health.get(day);
    const g = glucose.get(day);
    if (g) {
      values.glucose_peak = g.high;
      values.glucose_samples = g.samples;
    }
    return {
      day,
      values: { ...values, ...detail?.values },
      incomplete,
      foodNames: connected.foodNames,
      foods: [...foods.values()],
      supplementSources: [...supplements.values()],
      energy: nutrition.rows.find((r) => r.nutrient === "calories")?.total ?? undefined,
      ...observations(group),
      responses: detail?.responses,
      peptides: detail?.peptides,
    };
  });
}

export function timeline(days: DashboardDay[], key: string) {
  return days.map(({ day, values }, i) => {
    const value = values[key];
    const week = numbers(days.slice(Math.max(0, i - 6), i + 1).map((d) => d.values[key]));
    return {
      day,
      value,
      rolling: value !== undefined && week.length >= 3 ? mean(week) : undefined,
      coverage: week.length,
    };
  });
}

export const minimumPairs = 7;
export function compare(
  days: DashboardDay[],
  xKey: string,
  yKey: string,
  lag: number,
  excludeIncomplete = false,
) {
  const points = days.flatMap((row, i) => {
    // Pair by calendar day before dropping missing observations.
    const next = days[i + lag],
      x = row.values[xKey],
      y = next?.values[yKey];
    if (x === undefined || y === undefined) return [];
    if (excludeIncomplete && (row.incomplete.includes(xKey) || next.incomplete.includes(yKey))) return [];
    return [{ x, y, day: row.day, end: next.day }];
  });
  const count = points.length;
  if (count < minimumPairs) return { points, r: null };
  // A single flagged day must never be enough to suggest a blood association.
  for (const [key, axis] of [
    [xKey, "x"],
    [yKey, "y"],
  ] as const) {
    if (key === "red" || key === "blood") {
      const positive = points.filter((p) => p[axis] === 1).length;
      if (Math.min(positive, count - positive) < 3) return { points, r: null };
    }
  }
  return { points, r: pearson(points) };
}

export function pearson(points: { x: number; y: number }[]) {
  if (points.length < minimumPairs) return null;
  const mx = mean(points.map((p) => p.x))!,
    my = mean(points.map((p) => p.y))!;
  let xx = 0,
    yy = 0,
    xy = 0;
  for (const { x, y } of points) {
    xx += (x - mx) ** 2;
    yy += (y - my) ** 2;
    xy += (x - mx) * (y - my);
  }
  const varies = points.some((p) => p.x !== points[0].x) && points.some((p) => p.y !== points[0].y);
  if (!varies || !xx || !yy) return null;
  const r = Math.max(-1, Math.min(1, xy / Math.sqrt(xx * yy)));
  return r;
}

export const mixKeys = ["protein_g", "carbs_g", "fat_g"] as const;
export function macroMix(days: DashboardDay[]) {
  const complete = days.filter((d) =>
    mixKeys.every((k) => d.values[k] !== undefined && !d.incomplete.includes(k)),
  );
  const kcal = mixKeys.map(
    (key) => complete.reduce((sum, d) => sum + d.values[key]!, 0) * (key === "fat_g" ? 9 : 4),
  );
  const total = kcal.reduce((sum, x) => sum + x, 0);
  return {
    count: complete.length,
    shares: total ? mixKeys.map((key, i) => ({ key, percent: (100 * kcal[i]) / total })) : [],
  };
}

export function foodPatterns(days: DashboardDay[], key: Macro) {
  const weekdays = Array.from({ length: 7 }, () => [] as number[]);
  const totals = new Map<string, { name: string; total: number; count: number }>();
  let sum = 0;
  for (const row of days) {
    const value = row.values[key];
    if (value !== undefined) weekdays[(new Date(row.day + "T12:00Z").getUTCDay() + 6) % 7].push(value);
    for (const { name, amounts } of row.foods) {
      const amount = amounts[key];
      if (!amount) continue;
      const id = name.toLowerCase();
      const item = totals.get(id) ?? { name, total: 0, count: 0 };
      item.total += amount;
      item.count++;
      sum += amount;
      totals.set(id, item);
    }
  }
  return {
    weekdays: weekdays.map((values) => ({ avg: mean(values), count: values.length })),
    foods: [...totals.values()].sort((a, b) => b.total - a.total).slice(0, 5),
    sum,
  };
}
