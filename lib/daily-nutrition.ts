import { type JournalEntry, dateKey } from "@/lib/journal";
import { macroKeys } from "@/lib/meal";
import {
  addAmounts,
  normalizedNutrient,
  nutrientDefinitions,
  nutrientKeys,
  scaleNutrients,
  type Amount,
  type Nutrient,
  type NutrientKey,
  type NutrientProfile,
} from "@/lib/nutrients";
import { type DoseRecord as Dose } from "@/lib/dose";
export function inferNutrientProfile(name: string, dose: Dose | undefined): NutrientProfile | undefined {
  // Exact single-nutrient names only; a multivitamin/product name proves nothing.
  const form = /^(?:vitamin\s*)?d[ -]?3(?:\s*\(cholecalciferol\))?$/i.test(name.trim())
    ? "d3"
    : /^(?:vitamin\s*)?d[ -]?2(?:\s*\(ergocalciferol\))?$/i.test(name.trim())
      ? "d2"
      : /^vitamin\s*d$/i.test(name.trim())
        ? "unspecified"
        : null;
  if (
    !form ||
    !dose ||
    dose.dilution ||
    dose.amountPerUnit === null ||
    !["IU", "mcg", "mg", "g"].includes(dose.amountUnit)
  )
    return;
  return {
    unitName: dose.unitName,
    derivedFromDose: true,
    nutrients: [
      {
        nutrient: "vitamin_d",
        form,
        unit: dose.amountUnit as Nutrient["unit"],
        amount: { value: dose.amountPerUnit, low: dose.amountPerUnit, high: dose.amountPerUnit },
        basis: "user_confirmed",
        notes: "From explicitly recorded single-nutrient name and strength; verify the product label.",
      },
    ],
  };
}
export function dailyNutrition(entries: JournalEntry[], day: string, allEntries: JournalEntry[] = entries) {
  const actual = entries.filter((e) => dateKey(e.occurredAt) === day);
  type Contribution = {
    entryId: string;
    intakeId?: string;
    name: string;
    source: "food" | "supplement";
    nutrient: NutrientKey;
    form: Nutrient["form"];
    amount: Amount;
    basis: Nutrient["basis"];
    notes: string;
  };
  const contributions: Contribution[] = [];
  let unknownMeals = 0,
    foodComponents = 0,
    unquantifiedDoses = 0,
    excludedPlanned = 0,
    pendingReviews = 0;
  const foodCoverage = new Map<NutrientKey, number>();
  const standaloneIds = new Set(
    allEntries.filter((e) => e.kind === "medication").map((e) => e.details.intakeId || e.id),
  );
  function add(
    n: Nutrient,
    source: Contribution["source"],
    entryId: string,
    name: string,
    intakeId?: string,
  ) {
    const v = normalizedNutrient(n);
    contributions.push({
      entryId,
      intakeId,
      name,
      source,
      nutrient: v.nutrient,
      form: v.form,
      amount: v.amount,
      basis: v.basis,
      notes: v.notes,
    });
  }
  const seen = new Set<string>();
  function dose(
    entryId: string,
    id: string,
    name: string,
    change: string | undefined,
    d: Dose | undefined,
    profile: NutrientProfile | undefined,
  ) {
    if (seen.has(id)) return;
    seen.add(id);
    if (change === "planned") {
      excludedPlanned++;
      return;
    }
    if (change !== "taken") return;
    if (
      !profile ||
      !profile.nutrients.length ||
      !d ||
      d.numberOfUnits === null ||
      profile.unitName.toLowerCase() !== d.unitName.toLowerCase()
    ) {
      unquantifiedDoses++;
      return;
    }
    for (const n of scaleNutrients(profile.nutrients, d.numberOfUnits))
      add(n, "supplement", entryId, name, id);
  }
  for (const e of actual) {
    const d = e.details;
    // Medicines, peptides and cannabis are not missing nutrient sources merely
    // because no food composition was recorded. Explicit composition still counts.
    if (
      e.kind === "medication" &&
      (d.substanceCategory === "supplement" || d.nutrientProfile?.nutrients.length)
    )
      dose(e.id, d.intakeId || e.id, d.medication || e.title, d.change, d.doseRecord, d.nutrientProfile);
    if (e.kind !== "meal") continue;
    for (const s of d.supplements || [])
      if (!standaloneIds.has(s.id)) dose(e.id, s.id, s.name, s.change, s.doseRecord, s.nutrientProfile);
    const meal = d.meal;
    if (!meal) {
      unknownMeals++;
      if (e.aiReview?.suggestions.meal) pendingReviews++;
      continue;
    }
    if (meal.consumption !== "confirmed" && meal.consumption !== "partial") {
      excludedPlanned++;
      continue;
    }
    for (const c of meal.components) {
      foodComponents++;
      const present = new Set<NutrientKey>();
      for (const k of macroKeys)
        if (c.macros[k]) {
          present.add(k);
          add(
            {
              nutrient: k,
              amount: c.macros[k]!,
              unit: nutrientDefinitions[k].unit,
              form: "unspecified",
              basis:
                (c.macro_sources?.[k] || c.macro_basis) === "label" ||
                (c.macro_sources?.[k] || c.macro_basis) === "user_confirmed" ||
                (c.macro_sources?.[k] || c.macro_basis) === "previous_meal"
                  ? ((c.macro_sources?.[k] || c.macro_basis) as Nutrient["basis"])
                  : "food_estimate",
              notes: c.notes,
            },
            "food",
            e.id,
            c.name,
          );
        }
      for (const n of c.micronutrients || []) {
        if (macroKeys.includes(n.nutrient as (typeof macroKeys)[number])) continue;
        present.add(n.nutrient);
        add(n, "food", e.id, c.name);
      }
      for (const k of present) foodCoverage.set(k, (foodCoverage.get(k) || 0) + 1);
    }
  }
  const rows = nutrientKeys
    .filter((k) => k === "vitamin_d" || contributions.some((c) => c.nutrient === k))
    .map((k) => {
      const matching = contributions.filter((c) => c.nutrient === k);
      const sum = (xs: Contribution[]) => xs.reduce<Amount | null>((a, c) => addAmounts(a, c.amount), null);
      const total = sum(matching);
      return {
        nutrient: k,
        ...nutrientDefinitions[k],
        food: sum(matching.filter((c) => c.source === "food")),
        supplements: sum(matching.filter((c) => c.source === "supplement")),
        total,
        knownD3: k === "vitamin_d" ? sum(matching.filter((c) => c.form === "d3")) : null,
        unknownFoodComponents: foodComponents - (foodCoverage.get(k) || 0) + unknownMeals,
        estimated: matching.some(
          (c) =>
            c.basis === "food_estimate" || c.basis === "previous_meal" || c.amount.low !== c.amount.high,
        ),
        contributions: matching,
      };
    });
  return {
    day,
    timezone: process.env.NEXT_PUBLIC_DIGEST_TIMEZONE || "UTC",
    rows,
    unknownMeals,
    unquantifiedDoses,
    excludedPlanned,
    pendingReviews,
    notice:
      "Logged intake, not absorbed amount. Subtotals exclude unknown amounts, skipped doses, and unconfirmed/planned food. A missing nutrient is not zero. Estimates retain their ranges.",
  };
}
