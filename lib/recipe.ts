import { blankFood, foodInput } from "./foods";
import { emptyMacros, macroKeys, type MealBreakdown } from "./meal";
import { addAmounts, normalizedNutrient, nutrientKeys, type Nutrient } from "./nutrients";

// Store a reference for the full batch. The usual foodComponent conversion scales
// the complete recipe, including each ingredient, to the portion selected later.
export function batchRecipe(meal: MealBreakdown, name: string, yieldAmount: number, unit: "serving" | "g") {
  const parts = meal.components;
  if (!parts.length || !(yieldAmount > 0) || yieldAmount > 100000 || !name.trim())
    throw new Error("Enter a recipe name and a positive batch yield.");
  const macros = emptyMacros() as MealBreakdown["totals"];
  for (const k of macroKeys)
    if (parts.every((c) => c.macros[k] != null)) {
      for (const c of parts) macros[k] = addAmounts(macros[k], c.macros[k]!);
    }
  const micros: Nutrient[] = [];
  for (const key of nutrientKeys) {
    if (macroKeys.some((k) => k === key)) continue;
    const byPart = parts.map((c) =>
      (c.micronutrients ?? []).filter((n) => n.nutrient === key).map(normalizedNutrient),
    );
    if (byPart.some((list) => !list.length)) continue;
    const items = byPart.flat();
    const forms = new Set(items.map((i) => i.form));
    micros.push({
      ...items[0],
      basis: "food_estimate",
      form: forms.size === 1 ? items[0].form : "unspecified",
      amount: items.slice(1).reduce((sum, item) => addAmounts(sum, item.amount), items[0].amount),
      notes: "Batch total across recorded components.",
    });
  }
  const ingredients = parts.map((c) => ({
    name: c.name.slice(0, 160),
    product: c.product,
    foodId: c.foodId,
    part_of: null,
    quantity: c.quantity,
    nutrition: {
      per: c.quantity,
      macros: c.macros,
      micronutrients: c.micronutrients,
      basis: c.macro_basis,
    },
    evidence: c.macro_basis,
    confidence: c.confidence,
    possible_triggers: [...new Set(c.ingredients.flatMap((i) => i.possible_triggers))].slice(0, 12),
    notes: "Batch ingredient",
  }));
  const nested = parts.flatMap((c) =>
    c.ingredients.map((i) => ({ ...i, part_of: i.part_of || c.name.slice(0, 160) })),
  );
  if (ingredients.length + nested.length > 60)
    throw new Error("This batch has more than 60 ingredients. Save a smaller group of dishes.");
  return foodInput.parse({
    ...blankFood(crypto.randomUUID(), name),
    kind: "recipe",
    ingredients: [...ingredients, ...nested],
    ingredientsComplete: parts.every((c) => c.ingredients_complete),
    labelIngredients:
      parts
        .map((c) => c.label_ingredients)
        .filter(Boolean)
        .join(", ")
        .slice(0, 5000) || null,
    sourceNote: "Saved from a meal. Nutrition is known only where all components supplied amounts.",
    nutrition: {
      per: {
        unit,
        amount: { value: yieldAmount, low: yieldAmount, high: yieldAmount },
        basis: "user_confirmed",
        notes: "Full batch yield",
      },
      macros,
      micronutrients: micros,
      basis: "recipe_estimate",
    },
  });
}
