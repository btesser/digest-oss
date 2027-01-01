import type { DashboardDay } from "./dashboard";
import type { JournalEntry } from "./journal";
import { journalDate } from "./journal-date.mts";
import { shiftCalendarDay } from "./journal-trends";
import type { Strategy } from "./strategy-schema";

export type Exposure = {
  time: string;
  food: string;
  names: string[];
  uncertain: string[];
  tags: string[];
  complete: boolean;
};
export type Rating = { time: string; scores: Record<string, number> };
const clean = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFKC")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
const uncertain = /\b(possibly|possible|may contain|assumed|likely|unknown|suspected|maybe|optional)\b|\?/i;
const groups: Record<string, string[]> = {
  "Milk & dairy": [
    "milk",
    "dairy",
    "cheese",
    "whey",
    "yogurt",
    "yoghurt",
    "casein",
    "buttermilk",
    "mozzarella",
    "parmesan",
    "cheddar",
    "ice cream",
  ],
  Wheat: ["wheat", "semolina", "durum"],
  Garlic: ["garlic"],
  Onion: ["onion", "onions", "shallot", "shallots"],
  Soy: ["soy", "soybean", "soybeans", "tofu", "edamame"],
  Egg: ["egg", "eggs"],
  Peanut: ["peanut", "peanuts"],
  Caffeine: ["caffeine", "coffee", "espresso"],
  "Sugar alcohols": [
    "sugar alcohols",
    "sorbitol",
    "mannitol",
    "xylitol",
    "maltitol",
    "erythritol",
    "isomalt",
    "lactitol",
  ],
  Lactose: ["lactose"],
  Fructose: ["fructose"],
  "Corn syrup": ["corn syrup"],
  Inulin: ["inulin", "chicory root"],
  "Carbonated water": ["carbonated water", "sparkling water"],
};
export const groupNames = Object.keys(groups);
export const outcomes = [
  ["severity", "Peak symptom", "/10"],
  ["bloating", "Bloating", "/10"],
  ["urgency", "Bowel urgency", "/10"],
  ["abdominal_pain", "Abdominal pain", "/10"],
  ["flatulence", "Flatulence", "/10"],
  ["belching", "Belching", "/10"],
  ["diarrhea", "Diarrhea", "/10"],
  ["constipation", "Constipation", "/10"],
  ["reflux", "Reflux", "/10"],
  ["nausea", "Nausea", "/10"],
  ["heartburn", "Heartburn", "/10"],
  ["cramps", "Cramps", "/10"],
  ["loose", "Bristol 6–7", "%"],
  ["hard", "Bristol 1–2", "%"],
  ["atypical", "Bristol 1–2 or 6–7", "%"],
  ["gut_score", "Throne gut score", "pts"],
  ["fermentation_score", "Fermentation", "/10"],
  ["hydrogen_ppm", "Hydrogen", "ppm"],
  ["methane_ppm", "Methane", "ppm"],
  ["glucose", "Mean glucose", "mg/dL"],
] as const;
const symptomKeys = new Map<string, string>(
  outcomes.filter(([, , unit]) => unit === "/10").map(([key, label]) => [clean(label), key]),
);
export function observations(entries: JournalEntry[]) {
  const exposures: Exposure[] = [],
    ratings: Rating[] = [];
  let unresolved = false;
  for (const e of entries) {
    const d = e.details;
    if (e.kind !== "meal" && e.kind !== "symptom") continue;
    const time = journalDate(Date.parse(e.occurredAt));
    if (e.kind === "symptom") {
      const scores: Record<string, number> = {};
      function add(label: string, value: number) {
        if (!Number.isFinite(value) || value < 0 || value > 10) return;
        scores.severity = Math.max(scores.severity ?? 0, value);
        const key = symptomKeys.get(clean(label));
        if (key) scores[key] = Math.max(scores[key] ?? 0, value);
      }
      if (d.foodMarbleRatings?.length) for (const r of d.foodMarbleRatings) add(r.label ?? "", r.score);
      else if (d.severity != null) {
        // A single severity on a multi-symptom report is an overall score only.
        add(d.symptoms?.length === 1 ? d.symptoms[0] : "", d.severity);
      }
      if (scores.severity != null) ratings.push({ time, scores });
      continue;
    }
    const meal = d.meal;
    if (meal?.consumption === "planned") continue;
    if (!meal?.components?.length || meal.consumption === "unknown") {
      unresolved = true;
      continue;
    }
    for (const c of meal.components) {
      const explicit = [c.name],
        possible: string[] = [],
        tags: string[] = [];
      for (const i of c.ingredients ?? []) {
        (i.confidence === "low" || uncertain.test(i.name) ? possible : explicit).push(i.name);
        tags.push(...(i.possible_triggers ?? []));
      }
      if (c.label_ingredients) {
        const [ingredients, advisory] = c.label_ingredients.split(
          /\b(?:may contain|made in a facility|processed in a facility|manufactured on shared)\b/i,
        );
        explicit.push(...ingredients.split(/[,;\n]/));
        if (advisory) possible.push(advisory);
      }
      for (const n of c.micronutrients ?? []) {
        if (n.amount.value <= 0) continue;
        if (n.nutrient === "caffeine") explicit.push("caffeine");
        if (n.nutrient === "lactose_g") explicit.push("lactose");
        if (n.nutrient === "fructose_g") explicit.push("fructose");
        if (n.nutrient === "sugar_alcohols_g") explicit.push("sugar alcohols");
      }
      exposures.push({
        time,
        food: c.name,
        names: explicit,
        uncertain: possible,
        tags,
        complete: !!c.ingredients_complete,
      });
    }
  }
  return { exposures, ratings, unresolved };
}
function matches(text: string, term: string) {
  return (" " + text + " ").includes(" " + term + " ");
}
export function matchExposure(item: Exposure, query: string) {
  const group = groupNames.find((k) => k.toLowerCase() === query.trim().toLowerCase());
  const terms = group ? groups[group] : [clean(query)];
  function hit(name: string) {
    const text = clean(name);
    if (
      group === "Milk & dairy" &&
      /\b(?:oat|almond|coconut|soy|cashew|rice|plant|pea) (?:milk|cheese|yogurt)\b/.test(text)
    )
      return false;
    return terms.some(
      (term) =>
        term &&
        matches(text, term) &&
        !matches(text, term + " free") &&
        !matches(text, "no " + term) &&
        !matches(text, "without " + term) &&
        !matches(text, "non " + term),
    );
  }
  const direct = item.names.find((name) => hit(name) && !uncertain.test(name));
  if (direct) return { matched: direct, possible: false };
  const guess = [...item.uncertain, ...item.tags, ...item.names].find(hit);
  if (guess) return { matched: guess, possible: true };
}

export type Pair = {
  day: string;
  end: string;
  value?: number;
  mentions: boolean;
  meals: string[];
  possible: boolean;
  partial: boolean;
  time?: string;
};
const avg = (rows: Pair[]) =>
  rows.length ? rows.reduce((s, r) => s + r.value!, 0) / rows.length : undefined;
export function foodQuery(days: DashboardDay[], query: string) {
  const names = days[0]?.foodNames;
  const key = query.trim().toLowerCase().replace(/\s+/g, " ");
  return names && Object.hasOwn(names, key) ? names[key] : query;
}
export function compareExposure(
  days: DashboardDay[],
  query: string,
  outcome: string,
  lag: number,
  strategy: Strategy,
  today: string,
  includePossible = false,
) {
  query = foodQuery(days, query);
  const pairs: Pair[] = [];
  const byDay = new Map(days.map((d) => [d.day, d]));
  let excluded = 0;
  for (const d of days) {
    if (d.day >= today || !(d.values.meals ?? 0)) continue;
    const items = d.exposures ?? [];
    const hits = items.flatMap((item) => {
      const hit = matchExposure(item, query);
      return hit ? [{ item, ...hit }] : [];
    });
    const direct = hits.filter((h) => !h.possible);
    const chosen = includePossible ? hits : direct;
    const partial = d.unresolved || ((d.values.meals ?? 0) < 2 && strategy.days[d.day] !== "complete");
    if (!items.length || partial || strategy.days[d.day] === "partial" || (!chosen.length && hits.length)) {
      excluded++;
      continue;
    }
    const end = shiftCalendarDay(d.day, lag),
      next = byDay.get(end);
    const scores =
      next?.ratings?.flatMap((r) => (r.scores[outcome] === undefined ? [] : [r.scores[outcome]])) ?? [];
    let value = scores.length ? Math.max(...scores) : next?.values[outcome];
    if (end >= today || (outcome === "glucose" && (next?.values.glucose_samples ?? 0) < 216))
      value = undefined;
    const meals = [
      ...new Set(
        chosen.map(
          (h) =>
            h.item.time.slice(11, 16) +
            " " +
            h.item.food +
            (h.item.food === h.matched ? "" : " · " + h.matched.slice(0, 60)),
        ),
      ),
    ];
    pairs.push({
      day: d.day,
      end,
      value,
      mentions: chosen.length > 0,
      possible: chosen.some((h) => h.possible),
      meals,
      partial: items.some((i) => !i.complete),
    });
  }
  const seen = pairs.filter((p) => p.mentions),
    withFood = seen.filter((p) => p.value !== undefined);
  const other = pairs.filter((p) => !p.mentions && p.value !== undefined);
  const a = avg(withFood),
    b = avg(other);
  const diff = withFood.length >= 3 && other.length >= 3 ? a! - b! : undefined;
  const stable =
    diff !== undefined &&
    diff !== 0 &&
    Math.min(withFood.length, other.length) >= 5 &&
    withFood.every((p) => Math.sign(avg(withFood.filter((x) => x !== p))! - b!) === Math.sign(diff)) &&
    other.every((p) => Math.sign(a! - avg(other.filter((x) => x !== p))!) === Math.sign(diff));
  return { query, pairs, seen, withFood, other, a, b, diff, stable, excluded };
}
// A second, strictly time-ordered view. Count one follow-up per mention time,
// show nearby meals and leave unobserved windows blank.
export function afterMeals(
  days: DashboardDay[],
  query: string,
  outcome: string,
  hours: number,
  includePossible = false,
) {
  query = foodQuery(days, query);
  const items = days.flatMap((d) => d.exposures ?? []);
  const ratings = days.flatMap((d) => d.ratings ?? []).filter((r) => r.scores[outcome] !== undefined);
  const hits = items.filter((item) => {
    const h = matchExposure(item, query);
    return h && (!h.possible || includePossible);
  });
  return [...Map.groupBy(hits, (i) => i.time)]
    .sort(([a], [b]) => Date.parse(b) - Date.parse(a))
    .map(([time, foods]) => {
      const at = Date.parse(time);
      const within = (t: string) => Date.parse(t) > at && Date.parse(t) <= at + hours * 3600000;
      const next = ratings
        .filter((r) => within(r.time))
        .sort((a, b) => Date.parse(a.time) - Date.parse(b.time))[0];
      const intervening = items.some(
        (i) => within(i.time) && (!next || Date.parse(i.time) < Date.parse(next.time)),
      );
      return {
        time,
        foods: foods.map((f) => f.food),
        next: next?.time,
        score: next?.scores[outcome],
        intervening,
      };
    });
}
