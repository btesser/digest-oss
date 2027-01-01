import { mean, numbers, type DashboardDay } from "./dashboard";
import { shiftCalendarDay } from "./journal-trends";
import { type Plan, type Strategy } from "./strategy-schema";
import type { NutrientKey } from "./nutrients";

export const weekdays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
export const weekday = (day: string) => (new Date(day + "T12:00Z").getUTCDay() + 6) % 7;
export const factor = (unit: Strategy["unit"]) => (unit === "lb" ? 1 / 0.45359237 : 1);
export function planFor(plans: Plan[], day: string) {
  return plans.filter((p) => p.start <= day).sort((a, b) => b.start.localeCompare(a.start))[0] as
    Plan | undefined;
}
export function targetsFor(plan: Plan, day: string): Partial<Record<NutrientKey, number>> {
  const total = plan.shares.reduce((s, v) => s + v, 0);
  const budget = plan.calories * 7;
  const i = weekday(day);
  // Round cumulative fractions so the seven integers add up exactly.
  const through = (n: number) =>
    Math.round((plan.shares.slice(0, n).reduce((s, v) => s + v, 0) * budget) / total);
  const calories = through(i + 1) - through(i);
  const t = { ...plan.targets, calories };
  if (plan.carbBalance && t.protein_g && t.fat_g)
    t.carbs_g = Math.round((calories - 4 * t.protein_g - 9 * t.fat_g) / 4);
  return t;
}
export function withBody(days: DashboardDay[], strategy: Strategy) {
  return days.map((d) => ({ ...d, values: { ...d.values, ...strategy.body[d.day] } }));
}
export function qualify(d: DashboardDay, strategy: Strategy) {
  const flag = strategy.days[d.day];
  if (flag === "partial") return { reason: "Marked partial" };
  if (typeof flag === "number") return { value: flag, reason: "Manual total", low: flag, high: flag };
  const c = d.values.calories;
  if (!c || c <= 0 || !d.values.meals) return { reason: "No food total" };
  if (d.incomplete.includes("calories") || d.unresolved) return { reason: "Missing portions" };
  if (d.values.meals < 2 && flag !== "complete") return { reason: "One meal" };
  return {
    value: c,
    low: d.energy?.low ?? c,
    high: d.energy?.high ?? c,
    reason: flag === "complete" ? "Confirmed" : "Counted",
  };
}
const between = (a: string, b: string) => (Date.parse(b) - Date.parse(a)) / 86400000;
function median(data: number[]) {
  const mid = Math.floor(data.length / 2);
  return (data.sort((a, b) => a - b)[mid] + data[Math.floor((data.length - 1) / 2)]) / 2;
}
// Robust rate over actual calendar days. Require observations at both ends and
// keep short-term scale fluctuations out of the pairwise slope distribution.
export function weightRate(days: DashboardDay[]) {
  const weights = days.filter((d) => (d.values.weight ?? 0) > 0);
  if (
    weights.length < 6 ||
    between(weights[0].day, weights.at(-1)!.day) < 13 ||
    [days.slice(0, 7), days.slice(-7)].some(
      (week) => week.filter((d) => (d.values.weight ?? 0) > 0).length < 2,
    )
  )
    return;
  const slopes = weights.flatMap((a, i) =>
    weights.slice(i + 1).flatMap((b) => {
      const dt = between(a.day, b.day);
      return dt >= 7 ? [(b.values.weight! - a.values.weight!) / dt] : [];
    }),
  );
  if (slopes.length >= 5) return median(slopes) * 7;
}
export function smoothed(days: DashboardDay[], key = "weight") {
  return days.map((d, i) => {
    const observed = d.values[key];
    const week = numbers(days.slice(Math.max(0, i - 6), i + 1).map((r) => r.values[key]));
    return { day: d.day, observed, trend: observed != null && week.length >= 3 ? mean(week) : undefined };
  });
}
export function expenditure(input: DashboardDay[], strategy: Strategy, today: string) {
  const recent = input.filter((d) => d.day < today).slice(-28);
  const first = recent.findIndex((d) => qualify(d, strategy).value !== undefined);
  const days = first < 0 ? recent : recent.slice(first);
  const records = days.map((d) => qualify(d, strategy));
  const used = numbers(records.map((r) => r.value));
  const intake = mean(used);
  const weights = days.filter((d) => (d.values.weight ?? 0) > 0).length;
  const rate = weightRate(days);
  const required = Math.max(12, Math.ceil(days.length * 0.6));
  const edgeCoverage = [records.slice(0, 7), records.slice(-7)].every(
    (w) => w.filter((r) => r.value != null).length >= 3,
  );
  const sufficient = days.length >= 14 && used.length >= required && edgeCoverage && rate !== undefined;
  // Short-window bookkeeping approximation, not a prediction of future weight.
  const balance = rate === undefined ? undefined : (7700 * rate) / 7;
  const rough = intake !== undefined && balance !== undefined ? intake - balance : undefined;
  const estimate =
    sufficient && rough !== undefined && rough >= 500 && rough <= 15000
      ? Math.round(rough / 10) * 10
      : undefined;
  const reliable =
    estimate !== undefined &&
    days.length >= 21 &&
    used.length >= days.length * 0.86 &&
    weights >= 12 &&
    Math.abs(rate!) < 1;
  const span =
    balance !== undefined && estimate !== undefined
      ? (["low", "high"] as const).map(
          (key) => Math.round((mean(numbers(records.map((r) => r[key])))! - balance) / 10) * 10,
        )
      : undefined;
  return {
    days,
    used: used.length,
    required,
    intake,
    weights,
    rate,
    balance,
    estimate,
    reliable,
    span,
    edgeCoverage,
  };
}

export function weekSummary(history: DashboardDay[], strategy: Strategy, end: string) {
  const start = shiftCalendarDay(end, -weekday(end));
  const week = Array.from({ length: 7 }, (_, i) => {
    const day = shiftCalendarDay(start, i);
    const row = history.find((d) => d.day === day);
    const plan = planFor(strategy.plans, day);
    const target = plan ? targetsFor(plan, day).calories : undefined;
    const amount = row ? qualify(row, strategy).value : undefined;
    return { day, target, amount, logged: row?.values.calories };
  });
  const planned = week.filter((d) => d.target !== undefined);
  const observed = planned.filter((d) => d.amount !== undefined);
  const budget = planned.reduce((sum, d) => sum + d.target!, 0);
  const logged = observed.reduce((sum, d) => sum + d.amount!, 0);
  const missing = planned.filter((d) => d.day < end && d.amount === undefined).length;
  return { week, planned: planned.length, budget, logged, missing, observed: observed.length };
}
export function nutrientSummary(days: DashboardDay[], key: NutrientKey, strategy: Strategy, today: string) {
  const closed = days.filter((d) => d.day < today && strategy.days[d.day] !== "partial");
  const known = closed.filter((d) => d.values[key] !== undefined);
  const complete = known.filter(
    (d) =>
      !d.incomplete.includes(key) &&
      !d.unresolved &&
      ((d.values.meals ?? 0) >= 2 || strategy.days[d.day] === "complete"),
  );
  const items = new Map<string, { name: string; amount: number; days: number; source: string }>();
  let sum = 0;
  for (const d of known)
    for (const food of [...d.foods, ...(d.supplementSources ?? [])]) {
      const value = food.amounts[key];
      if (!value) continue;
      const source = "supplement" in food ? "Supplement" : "Food";
      const id = source + food.name.toLowerCase();
      const previous = items.get(id) ?? { name: food.name, amount: 0, days: 0, source };
      sum += value;
      items.set(id, { ...previous, amount: previous.amount + value, days: previous.days + 1 });
    }
  const pairs = complete.flatMap((d) => {
    const p = planFor(strategy.plans, d.day);
    const target = p ? targetsFor(p, d.day)[key] : undefined;
    return target ? [d.values[key]! / target] : [];
  });
  return {
    known: known.length,
    complete: complete.length,
    avg: mean(complete.map((d) => d.values[key]!)),
    subtotal: mean(known.map((d) => d.values[key]!)),
    share: mean(pairs),
    paired: pairs.length,
    foods: [...items.values()].sort((a, b) => b.amount - a.amount),
    sum,
  };
}
