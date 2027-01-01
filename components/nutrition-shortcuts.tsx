"use client";
import { useState } from "react";
import { ArrowUpRight, Scale, ScanLine, Target, Wheat } from "lucide-react";
import { metricByKey } from "@/lib/dashboard";
import { type JournalEntry } from "@/lib/journal";
import { emptyMeal, macroKeys, normalizeMeal, type MealBreakdown } from "@/lib/meal";
import { observations, matchExposure } from "@/lib/sensitivities";
import { planFor } from "@/lib/strategy";
import type { Strategy } from "@/lib/strategy-schema";
import { type Section } from "./strategy-shared";
import "./strategy.css";

export function NutritionShortcuts({
  entries,
  day,
  strategy,
  go,
}: {
  entries: JournalEntry[];
  day: string;
  strategy: Strategy;
  go: (section: Section) => void;
}) {
  const plan = planFor(strategy.plans, day);
  const obs = observations(entries);
  const mentions = strategy.watch.filter((q) =>
    obs.exposures.some((e) => matchExposure(e, q)?.possible === false),
  );
  return (
    <section className="st-shortcuts">
      {mentions.length > 0 && <p>Tracked in these meals · {mentions.join(", ")}</p>}
      <div className="st-links">
        <button onClick={() => go("Strategy")}>
          <Target size={16} /> {plan ? "Plan & budget" : "Maintenance & goals"}
          <ArrowUpRight size={13} />
        </button>
        <button onClick={() => go("Sensitivities")}>
          <Wheat size={16} /> Food sensitivities <ArrowUpRight size={13} />
        </button>
        <button onClick={() => go("Body")}>
          <Scale size={16} /> Weigh in <ArrowUpRight size={13} />
        </button>
      </div>
    </section>
  );
}

export function QuickMacros({ onAdd }: { onAdd: (name: string, meal: MealBreakdown) => void }) {
  const [name, setName] = useState(""),
    [values, set] = useState<Record<string, string>>({});
  const parts = macroKeys.filter((k) => values[k]);
  const derived =
    values.protein_g && values.carbs_g && values.fat_g
      ? 4 * (+values.protein_g + +values.carbs_g) + 9 * +values.fat_g
      : undefined;
  const exact = (value: number) => ({ value, low: value, high: value });
  const valid =
    name.trim() &&
    parts.length &&
    parts.every((k) => +values[k] >= 0 && +values[k] <= 100000) &&
    (!derived || values.calories || derived <= 100000);
  function add() {
    const meal = emptyMeal();
    meal.consumption = "confirmed";
    const macros = Object.fromEntries(
      macroKeys.map((k) => [
        k,
        values[k] ? exact(+values[k]) : k === "calories" && derived != null ? exact(derived) : null,
      ]),
    ) as MealBreakdown["totals"];
    meal.components.push({
      name: name.trim(),
      product: null,
      quantity: {
        amount: exact(1),
        unit: "serving",
        basis: "user_confirmed",
        notes: "Manually entered portion",
      },
      ingredients: [],
      ingredients_complete: false,
      label_ingredients: null,
      label_serving: null,
      servings_consumed: exact(1),
      micronutrients: [],
      macros,
      macro_basis: "user_confirmed",
      confidence: "high",
      notes: "Quick add",
      ...(!values.calories && derived != null
        ? {
            macro_sources: { calories: "recipe_estimate" as const },
            notes: "Energy estimated from protein, carbohydrate and fat.",
          }
        : {}),
    });
    onAdd(name.trim(), normalizeMeal(meal));
  }
  return (
    <details className="st-quick">
      <summary>
        <ScanLine size={16} /> Quick add calories & macros
      </summary>
      <div className="st-fields">
        <label>
          Food name
          <input value={name} maxLength={180} onChange={(e) => setName(e.target.value)} />
        </label>
        {macroKeys.map((k) => (
          <label key={k}>
            {metricByKey[k].label} · {metricByKey[k].unit}
            <input
              min="0"
              type="number"
              inputMode="decimal"
              placeholder={k === "calories" && derived != null ? String(derived) : "Unknown"}
              value={values[k] ?? ""}
              onChange={(e) => set({ ...values, [k]: e.target.value })}
            />
          </label>
        ))}
      </div>
      <p>
        Enter amounts for the portion eaten. When calories are blank, all three macros can estimate energy
        using 4/4/9 kcal per gram.
      </p>
      <button type="button" disabled={!valid} className="btn secondary" onClick={add}>
        Add to meal for review
      </button>
    </details>
  );
}
