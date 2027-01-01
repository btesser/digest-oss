import { compare, pearson, mean, metricByKey, minimumPairs, type DashboardDay } from "./dashboard";
import { dateKey } from "./journal";

export type Question = { x: string; y: string; lag: number; topic: string };
export const questions: Question[] = [];
function ask(topic: string, xs: string[], ys: string[], lag = 1) {
  for (const x of xs) for (const y of ys) questions.push({ x, y, lag, topic });
}
// Fixed, directional questions. Don't fish across all the columns in the journal.
ask(
  "Sleep",
  ["carbs_g", "evening_carbs", "sugars_g", "exercise_minutes", "workout_minutes", "strain"],
  ["bedtime", "sleep_duration"],
);
ask("Activity", ["carbs_g", "sugars_g", "calories"], ["exercise_minutes", "workout_minutes", "strain"]);
ask("Activity", ["sleep_duration", "bedtime"], ["exercise_minutes", "workout_minutes", "strain"], 0);
ask("Heart", ["sleep_duration", "bedtime"], ["resting_heart_rate", "hrv"], 0);
ask(
  "Heart",
  ["strain", "exercise_minutes", "workout_minutes", "carbs_g", "glucose_sd"],
  ["resting_heart_rate", "hrv"],
);
ask(
  "Glucose",
  ["carbs_g", "sugars_g", "fiber_g", "sleep_duration", "exercise_minutes"],
  ["glucose", "glucose_sd"],
  0,
);
ask(
  "Gut",
  ["carbs_g", "fiber_g", "fat_g", "enzymes", "sugars_g"],
  ["severity", "atypical", "stools", "blood", "red"],
);
ask("Gut", ["exercise_minutes", "workout_minutes"], ["atypical", "severity"]);
ask("Gut", ["sleep_duration", "bedtime"], ["severity", "atypical", "stools", "bloating", "urgency"], 0);
ask("Gut", ["fiber_g", "carbs_g"], ["bloating", "urgency", "fermentation_score"]);

export function screenDays(days: DashboardDay[], today = dateKey()) {
  return days
    .filter((d) => d.day < today)
    .map((d) => {
      const values = { ...d.values };
      if ((values.meals ?? 0) < 2)
        for (const k of Object.keys(values)) {
          if (metricByKey[k]?.group === "Nutrition" || k === "enzymes") delete values[k];
        }
      if ((values.glucose_samples ?? 0) < 216)
        for (const k of ["glucose", "glucose_sd", "glucose_peak"]) delete values[k];
      return { ...d, values };
    });
}
type Point = { x: number; y: number };
export function splitGroups(points: Point[]) {
  if (!points.length) return;
  const sorted = points.map((p) => p.x).sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  const cut = (sorted[middle] + sorted[sorted.length - 1 - middle]) / 2;
  const lower = points.filter((p) => p.x <= cut),
    upper = points.filter((p) => p.x > cut);
  if (Math.min(lower.length, upper.length) < 3) return;
  const low = mean(lower.map((p) => p.y))!,
    high = mean(upper.map((p) => p.y))!;
  return { cut, low, high, nLow: lower.length, nHigh: upper.length, diff: high - low };
}

function slopeSign(points: Point[]) {
  const mx = mean(points.map((p) => p.x))!,
    my = mean(points.map((p) => p.y))!;
  return Math.sign(points.reduce((s, p) => s + (p.x - mx) * (p.y - my), 0));
}
export function patterns(input: DashboardDay[]) {
  const days = screenDays(input);
  return questions
    .map((q) => {
      const { points, r } = compare(days, q.x, q.y, q.lag, true);
      const groups = splitGroups(points);
      const n = points.length,
        mid = Math.floor(n / 2);
      const stable =
        r !== null &&
        Math.abs(r) >= 0.2 &&
        n >= minimumPairs * 2 &&
        !!groups &&
        Math.sign(r) === Math.sign(groups.diff) &&
        slopeSign(points.slice(0, mid)) === Math.sign(r) &&
        slopeSign(points.slice(mid)) === Math.sign(r) &&
        points.every((_, i) => slopeSign(points.filter((_p, j) => i !== j)) === Math.sign(r));
      const rank =
        (stable ? 2 : 0) + (r != null && groups ? 1 : 0) + Math.abs(r ?? 0) * Math.sqrt(n / (n + 20));
      return { ...q, points, r, groups, rank, stable };
    })
    .sort((a, b) => b.rank - a.rank || b.points.length - a.points.length);
}

export function topQuestions(items: ReturnType<typeof patterns>) {
  const picked: typeof items = [];
  for (const item of items) {
    if (!item.stable || picked.some((p) => p.topic === item.topic || p.y === item.y)) continue;
    picked.push(item);
    if (picked.length === 3) break;
  }
  return picked;
}

// Remove the average for each weekday on both axes. Use repeated weekdays
// only, with enough residual degrees of freedom for a descriptive comparison.
export function withinWeekday(points: (Point & { day: string })[]) {
  const groups = Map.groupBy(points, (p) => new Date(p.day + "T12:00:00Z").getUTCDay());
  let xx = 0,
    xy = 0,
    yy = 0,
    n = 0,
    df = 0;
  for (const rows of groups.values()) {
    if (rows.length < 2) continue;
    const mx = mean(rows.map((p) => p.x))!,
      my = mean(rows.map((p) => p.y))!;
    n += rows.length;
    df += rows.length - 1;
    for (const { x, y } of rows) {
      xx += (x - mx) ** 2;
      xy += (x - mx) * (y - my);
      yy += (y - my) ** 2;
    }
  }
  if (n < 14 || df < 10 || xx < 1e-10 || yy < 1e-10) return null;
  return { r: Math.max(-1, Math.min(1, xy / Math.sqrt(xx * yy))), n };
}

// Pair with the initial day's outcome as well. Preserve gaps and skip binary flags.
export function changeCheck(
  days: DashboardDay[],
  points: (Point & { day: string; end: string })[],
  y: string,
  strict = true,
) {
  if (["red", "blood"].includes(y)) return null;
  const baseline = new Map(
    days.map((d) => [d.day, strict && d.incomplete.includes(y) ? undefined : d.values[y]]),
  );
  const changes = points.flatMap((p) => {
    const v = baseline.get(p.day);
    return p.day === p.end || v === undefined ? [] : [{ x: p.x, y: p.y - v }];
  });
  const r = pearson(changes);
  return r === null ? null : { r, n: changes.length };
}

// Removing all meals from one date at a time checks whether one day drives the direction.
export function mealCheck(points: (Point & { time: string })[]) {
  const r = pearson(points);
  const days = new Set(points.map((m) => m.time.slice(0, 10)));
  if (r === null || days.size < 5) return null;
  const omitted = Array.from(days, (day) => pearson(points.filter((m) => m.time.slice(0, 10) !== day)));
  return {
    r,
    consistent: omitted.some((v) => v === null)
      ? null
      : omitted.every((v) => Math.sign(v!) === Math.sign(r)),
  };
}
