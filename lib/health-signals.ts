import type { Measure } from "./connected-trends.mts";
import { dateKey, type JournalEntry } from "./journal";
import { journalDate } from "./journal-date.mts";
import { normalizedNutrient } from "./nutrients";
import type { ThroneObservation } from "./throne-store.mts";

export const whoopSignals = [
  ["bedtime", "Sleep start", "min from midnight", "Sleep"],
  ["wake_time", "Wake time", "min from midnight", "Sleep"],
  ["sleep_efficiency", "Sleep efficiency", "%", "Sleep"],
  ["workout_minutes", "WHOOP workouts", "min", "Activity"],
] as const;
export const signals = [
  ...whoopSignals,
  ["exercise_minutes", "Apple exercise", "min", "Activity"],
  ["apple_rhr", "Apple resting HR", "bpm", "Activity"],
  ["steps", "Steps", "steps", "Activity"],
  ["glucose_peak", "Peak glucose", "mg/dL", "Glucose"],
  ["glucose_sd", "Glucose variability", "SD · mg/dL", "Glucose"],
  ["glucose_samples", "Glucose samples", "readings", "Glucose"],
  ["loose", "Bristol 6–7", "% rated", "Gut"],
  ["hard", "Bristol 1–2", "% rated", "Gut"],
  ["atypical", "Bristol 1–2 or 6–7", "% rated", "Gut"],
  ["rated", "Bristol ratings", "logged", "Gut"],
  ["blood", "Possible blood · journal", "0/1", "Gut"],
  ["red", "Visible red · Throne", "0/1", "Gut"],
  ["gut_score", "Throne gut score", "score", "Gut"],
  ["bloating", "Bloating", "/10", "Gut"],
  ["abdominal_pain", "Abdominal pain", "/10", "Gut"],
  ["urgency", "Bowel urgency", "/10", "Gut"],
  ["diarrhea", "Diarrhea", "/10", "Gut"],
  ["constipation", "Constipation", "/10", "Gut"],
  ["reflux", "Reflux", "/10", "Gut"],
  ["fatigue", "Fatigue", "/10", "Gut"],
  ["evening_carbs", "Carbs from 6 pm", "g", "Nutrition"],
] as const;

export type MealResponse = {
  time: string;
  label: string;
  carbs?: number;
  sugar?: number;
  before: number;
  peak: number;
  rise: number;
  minutes: number;
};
export type Peptide = { name: string; status: "taken" | "skipped"; time: string };
type SignalDay = {
  values: Record<string, number | undefined>;
  peptides: Peptide[];
  responses: MealResponse[];
};
const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
const min = 60000;
export function clockLabel(value: number) {
  const n = ((Math.round(value) % 1440) + 1440) % 1440;
  return Math.floor(n / 60) + ":" + String(n % 60).padStart(2, "0");
}

// Use actual portions, and only quantify a meal if every component has that nutrient.
function mealAmounts(entry: JournalEntry) {
  const parts = entry.details.meal?.components ?? [];
  function sum(xs: (number | undefined)[]) {
    const known = xs.filter((n): n is number => n !== undefined);
    if (known.length && known.length === parts.length) return known.reduce((a, b) => a + b, 0);
  }
  return {
    carbs: sum(parts.map((c) => c.macros.carbs_g?.value)),
    sugar: sum(
      parts.map((c) => {
        const sugar = c.micronutrients?.find((n) => n.nutrient === "sugars_g");
        return sugar ? normalizedNutrient(sugar).amount.value : undefined;
      }),
    ),
  };
}
function consumed(e: JournalEntry) {
  return e.kind === "meal" && ["partial", "confirmed"].includes(e.details.meal?.consumption ?? "");
}
export function mealResponses(entries: JournalEntry[], points: [string, number][]) {
  const stream = Array.from(new Map(points.map(([time, v]) => [Date.parse(time), v])).entries())
    .filter(([time, v]) => Number.isFinite(time) && Number.isFinite(v) && v > 0)
    .sort((a, b) => a[0] - b[0]);
  const meals = entries
    .filter((e) => e.kind === "meal" && e.details.meal?.consumption !== "planned")
    .sort((a, b) => Date.parse(a.occurredAt) - Date.parse(b.occurredAt));
  const responses: MealResponse[] = [];
  for (const [i, e] of meals.entries()) {
    if (!consumed(e)) continue;
    const at = Date.parse(e.occurredAt);
    if (
      [meals[i - 1], meals[i + 1]].some(
        (other) => other && Math.abs(at - Date.parse(other.occurredAt)) < 120 * min,
      )
    )
      continue;
    const amounts = mealAmounts(e);
    if (amounts.carbs === undefined && amounts.sugar === undefined) continue;
    const readings = stream.filter(([t]) => t >= at - 20 * min && t <= at + 120 * min);
    const pre = readings.filter(([t]) => t < at),
      post = readings.filter(([t]) => t >= at);
    if (
      pre.length < 2 ||
      post.length < 16 ||
      at - pre.at(-1)![0] > 10 * min ||
      post.at(-1)![0] < at + 110 * min ||
      readings.some(([t], j) => j > 0 && t - readings[j - 1][0] > 15 * min)
    )
      continue;
    const before = mean(pre.map(([, v]) => v));
    const [t, peak] = post.reduce((a, b) => (a[1] >= b[1] ? a : b));
    responses.push({
      time: journalDate(at),
      label: e.details.meal!.components.map((c) => c.name).join(" + "),
      ...amounts,
      before,
      peak,
      rise: peak - before,
      minutes: Math.round((t - at) / min),
    });
  }
  return responses;
}

export function healthSignals(
  entries: JournalEntry[],
  sessions: ThroneObservation[],
  metrics: Measure[],
  points: [string, number][],
  peptideName?: (name: string, formulation?: string) => string,
) {
  const result = new Map<string, SignalDay>();
  function row(day: string) {
    if (!result.has(day)) result.set(day, { values: {}, peptides: [], responses: [] });
    return result.get(day)!;
  }
  for (const item of mealResponses(entries, points)) row(item.time.slice(0, 10)).responses.push(item);
  const numeric = metrics.filter(
    (m) => m.value.trim() && Number.isFinite(+m.value) && Number.isFinite(Date.parse(m.date)),
  );
  const byDay = Map.groupBy(numeric, (m) => (m.date.length === 10 ? m.date : dateKey(m.date)));
  for (const [day, items] of byDay) {
    const v = row(day).values;
    function values(src: string, key: string, unit: string) {
      return items
        .filter((m) => m.source === src && m.metric === key && m.unit === unit)
        .map((m) => +m.value);
    }
    for (const [source, key, unit, to] of [
      ["apple_health", "resting_heart_rate", "count/min", "apple_rhr"],
      ["apple_health", "resting_heart_rate", "bpm", "apple_rhr"],
      ["totem_whoop", "sleep_efficiency", "%", "sleep_efficiency"],
    ]) {
      const nums = values(source, key, unit);
      if (nums.length) v[to] = mean(nums);
    }
    // Accept daily totals only. An absent workout record is never a rest day.
    for (const [source, key, unit, to] of [
      ["apple_health", "apple_exercise_time", "min", "exercise_minutes"],
      ["apple_health", "exercise_time", "min", "exercise_minutes"],
      ["apple_health", "step_count", "count", "steps"],
      ["totem_whoop", "workout_minutes", "min", "workout_minutes"],
    ]) {
      const matches = items.filter(
        (m) => m.source === source && m.metric === key && m.unit === unit && m.date.length === 10,
      );
      if (matches.length === 1 && +matches[0].value >= 0 && (to === "steps" || +matches[0].value <= 1440))
        v[to] = +matches[0].value;
    }
    let longest = 0;
    const recordedBed = values("totem_whoop", "time_in_bed", "min").length;
    const recordedAwake = values("totem_whoop", "sleep_awake", "min").length;
    for (const m of items) {
      if (m.source !== "totem_whoop" || m.metric !== "sleep_start" || m.unit !== "epoch_ms") continue;
      const start = +m.value,
        end = Date.parse(m.date);
      const sleep = items.find(
        (t) =>
          t.source === "totem_whoop" && t.metric === "sleep_asleep" && t.unit === "ms" && t.date === m.date,
      );
      if (
        !sleep ||
        +sleep.value <= longest ||
        !Number.isSafeInteger(start) ||
        end <= start ||
        end - start > 1440 * min ||
        +sleep.value > end - start + min
      )
        continue;
      longest = +sleep.value;
      const local = journalDate(start);
      // Assign main sleep to its wake date. Keep 23:55 and 00:05 ten minutes apart.
      const minutes = +local.slice(11, 13) * 60 + +local.slice(14, 16);
      const offset = local.slice(0, 10) === day ? minutes : minutes - 1440;
      v.bedtime = offset >= -720 && offset < 720 ? offset : undefined;
      v.sleep_duration = longest / 3600000;
      const wake = journalDate(end);
      v.wake_time = +wake.slice(11, 13) * 60 + +wake.slice(14, 16);
      if (!recordedBed) v.time_in_bed = (end - start) / min;
      if (!recordedAwake) v.sleep_awake = Math.max(0, end - start - longest) / min;
    }
  }
  for (const [day, list] of Map.groupBy(points, ([t]) => dateKey(t))) {
    const xs = list.map(([, v]) => v);
    const avg = mean(xs);
    if (xs.length >= 2) row(day).values.glucose_sd = Math.sqrt(mean(xs.map((x) => (x - avg) ** 2)));
  }
  const byId = new Map(entries.map((e) => [e.id, e]));
  const linked = new Set<string>();
  const stools: {
    day: string;
    bristol?: number | null;
    blood?: string;
    red?: boolean | null;
    score?: number | null;
  }[] = [];
  for (const s of new Map(sessions.map((s) => [s.id, s])).values()) {
    if (!s.hasStool) continue;
    const notes = s.linkedEntryIds
      .map((id) => byId.get(id))
      .filter((e): e is JournalEntry => e?.kind === "stool");
    notes.forEach((e) => linked.add(e.id));
    const codes = notes.map((n) => n.details.blood);
    const rated = s.scores.bristolStoolScale;
    stools.push({
      day: dateKey(s.completedAt),
      bristol:
        rated != null && rated >= 1 && rated <= 7
          ? rated
          : notes.find((e) => e.details.bristol)?.details.bristol,
      blood: codes.includes("possible") ? "possible" : codes.find((c) => c === "none_apparent"),
      red: s.visibleRedDetected,
      score: s.scores.gutHealthScore,
    });
  }
  for (const [day, group] of Map.groupBy(entries, (e) => dateKey(e.occurredAt))) {
    const data = row(day),
      v = data.values;
    const evening = group.filter(
      (e) => consumed(e) && +journalDate(Date.parse(e.occurredAt)).slice(11, 13) >= 18,
    );
    const grams = evening.map((e) => mealAmounts(e).carbs);
    if (grams.length && grams.every((n) => n !== undefined))
      v.evening_carbs = grams.reduce((a, b) => a + b, 0);
    for (const e of group) {
      const d = e.details;
      if (e.kind === "stool" && !linked.has(e.id)) stools.push({ day, bristol: d.bristol, blood: d.blood });
      if (
        e.kind === "medication" &&
        d.substanceCategory === "peptide" &&
        (d.change === "taken" || d.change === "skipped")
      ) {
        const name = (d.medication || e.title).trim().replace(/\s*[+/]\s*/g, " + ");
        data.peptides.push({
          name: peptideName?.(name, d.formulation) ?? name,
          status: d.change,
          time: journalDate(Date.parse(e.occurredAt)),
        });
      }
      for (const rating of d.foodMarbleRatings ?? []) {
        const key = (
          {
            "Abdominal Pain": "abdominal_pain",
            Bloating: "bloating",
            "Bowel Urgency": "urgency",
            Diarrhea: "diarrhea",
            Constipation: "constipation",
            Reflux: "reflux",
            Fatigue: "fatigue",
          } as Record<string, string>
        )[rating.label];
        if (key) v[key] = Math.max(v[key] ?? 0, rating.score);
      }
    }
  }
  for (const [day, list] of Map.groupBy(stools, (s) => s.day)) {
    const v = row(day).values;
    const types = list
      .map((s) => s.bristol)
      .filter((x): x is number => x != null && Number.isInteger(x) && x >= 1 && x <= 7);
    if (types.length) {
      v.rated = types.length;
      v.loose = (100 * types.filter((n) => n >= 6).length) / types.length;
      v.hard = (100 * types.filter((n) => n <= 2).length) / types.length;
      v.atypical = v.loose + v.hard;
    }
    const scores = list.map((s) => s.score).filter((s): s is number => s != null && Number.isFinite(s));
    if (scores.length) v.gut_score = mean(scores);
    if (list.some((s) => s.blood === "possible" || s.blood === "none_apparent"))
      v.blood = Number(list.some((s) => s.blood === "possible"));
    if (list.some((s) => typeof s.red === "boolean")) v.red = Number(list.some((s) => s.red === true));
  }
  return result;
}
