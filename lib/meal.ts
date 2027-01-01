import { z } from "zod/v3";
import { nutrientListInput } from "./nutrients.ts";
const evidence = z.enum(["label", "user_confirmed", "photo_estimate", "recipe_estimate", "previous_meal"]);
const confidence = z.enum(["high", "medium", "low"]);
export const estimateInput = z
  .object({
    value: z.number().nonnegative().max(100000),
    low: z.number().nonnegative().max(100000),
    high: z.number().nonnegative().max(100000),
  })
  .refine((v) => v.low <= v.value && v.value <= v.high, "Estimate must lie within its range");
export const quantityInput = z.object({
  amount: estimateInput.nullable(),
  unit: z.string().max(60),
  basis: evidence,
  notes: z.string().max(400),
});
export const macrosInput = z.object({
  calories: estimateInput.nullable(),
  protein_g: estimateInput.nullable(),
  carbs_g: estimateInput.nullable(),
  fat_g: estimateInput.nullable(),
  fiber_g: estimateInput.nullable(),
});
export const foodNutritionInput = z.object({
  per: quantityInput,
  macros: macrosInput,
  micronutrients: nutrientListInput.default([]),
  macro_sources: z.record(evidence).optional(),
  basis: evidence,
});
export const ingredientInput = z.object({
  name: z.string().min(1).max(160),
  foodId: z.string().uuid().optional(),
  product: z.string().max(200).nullable().optional(),
  nutrition: foodNutritionInput.nullable().optional(),
  part_of: z.string().max(160).nullable(),
  quantity: quantityInput,
  evidence,
  confidence,
  possible_triggers: z.array(z.string().max(80)).max(12),
  notes: z.string().max(500),
});
export const mealInput = z.object({
  version: z.literal(1),
  portion_notes: z.string().max(1000),
  consumption: z.enum(["planned", "confirmed", "partial", "unknown"]),
  components: z
    .array(
      z.object({
        foodId: z.string().uuid().optional(),
        name: z.string().min(1).max(180),
        product: z.string().max(200).nullable(),
        quantity: quantityInput,
        ingredients: z.array(ingredientInput).max(60),
        ingredients_complete: z.boolean(),
        label_ingredients: z.string().max(5000).nullable(),
        label_serving: z.string().max(300).nullable(),
        servings_consumed: estimateInput.nullable(),
        micronutrients: nutrientListInput.default([]),
        macros: macrosInput,
        macro_sources: z.record(evidence).optional(),
        macro_basis: evidence,
        confidence,
        notes: z.string().max(1000),
      }),
    )
    .max(12),
  totals: macrosInput,
  totals_complete: z.boolean(),
  assumptions: z.array(z.string().max(600)).max(20),
  memory_entry_ids: z.array(z.string().uuid()).max(6),
});
export type MealBreakdown = z.infer<typeof mealInput>;
export type Estimate = z.infer<typeof estimateInput>;
export const macroKeys = ["calories", "protein_g", "carbs_g", "fat_g", "fiber_g"] as const;
export function normalizeMeal(value: unknown): MealBreakdown {
  const meal = mealInput.parse(value);
  // Components contain their entire portion, including sauces/oils. Ingredients
  // describe that same food and must never be added again to the nutrition total.
  for (const key of macroKeys) {
    const parts = meal.components.map((c) => c.macros[key]).filter((v): v is Estimate => v !== null);
    meal.totals[key] = parts.length
      ? {
          value: round(parts.reduce((n, v) => n + v.value, 0)),
          low: round(parts.reduce((n, v) => n + v.low, 0)),
          high: round(parts.reduce((n, v) => n + v.high, 0)),
        }
      : null;
  }
  meal.totals_complete =
    meal.components.length > 0 &&
    meal.components.every((c) => macroKeys.every((k) => c.macros[k] !== null));
  return meal;
}
const round = (v: number) => Math.round(v * 10) / 10;
export function mealIngredients(meal: MealBreakdown) {
  return [...new Set(meal.components.flatMap((c) => c.ingredients.map((i) => i.name)))].slice(0, 120);
}

export const emptyMacros = () => ({
  calories: null,
  protein_g: null,
  carbs_g: null,
  fat_g: null,
  fiber_g: null,
});
export function emptyMeal(): MealBreakdown {
  return {
    version: 1,
    portion_notes: "",
    consumption: "planned",
    components: [],
    totals: emptyMacros(),
    totals_complete: false,
    assumptions: [],
    memory_entry_ids: [],
  };
}
