import { z } from "zod/v3";
import {
  foodNutritionInput,
  ingredientInput,
  emptyMacros,
  type MealBreakdown,
  type Estimate,
} from "./meal.ts";
import { scaleNutrients, normalizedNutrient, addAmounts, type Nutrient } from "./nutrients.ts";
export const barcodeMatches = (code: string | undefined, query: string) =>
  !!code && /^\d{8,14}$/.test(query) && code.padStart(14, "0") === query.padStart(14, "0");
export const foodInput = z.object({
  barcode: z
    .string()
    .regex(/^(?:\d{8}|\d{12,14})$/)
    .optional(),
  id: z.string().uuid(),
  name: z.string().trim().min(1).max(180),
  brand: z.string().trim().max(200).default(""),
  kind: z.enum(["generic", "branded", "recipe"]),
  photoId: z.string().uuid().nullable().default(null),
  catalogProductKey: z
    .string()
    .regex(/^[a-z0-9-]{1,100}$/)
    .optional(),
  productPhotoSource: z
    .object({
      photoId: z.string().uuid(),
      productUrl: z.string().max(350).url().startsWith("https://"),
      credit: z.string().min(1).max(80).optional(),
    })
    .optional(),
  manufacturerReference: z
    .object({
      source: z.string().min(1).max(80),
      url: z.string().url().startsWith("https://").max(350),
      nutrition: foodNutritionInput,
    })
    .optional(),
  labelPhotoIds: z.array(z.string().uuid()).max(12).default([]),
  nutrition: foodNutritionInput,
  ingredients: z.array(ingredientInput).max(60),
  labelIngredients: z.string().max(5000).nullable().default(null),
  ingredientsComplete: z.boolean().default(false),
  possibleTriggers: z.array(z.string().max(80)).max(12).default([]),
  sourceNote: z.string().max(1500).default(""),
});
export type FoodProfile = z.infer<typeof foodInput> & {
  createdAt: string;
  updatedAt: string;
  alias?: { name: string; preferredId: string; names: string[] };
};
export const foodUnits = [
  "g",
  "kg",
  "oz",
  "mL",
  "L",
  "US fl oz",
  "tbsp",
  "tsp",
  "serving",
  "piece",
  "bottle",
  "cup",
];
export const foodIdentity = (v: Pick<FoodProfile, "name" | "brand" | "kind">) =>
  [v.kind, v.brand, v.name]
    .map((s) =>
      s
        .toLowerCase()
        .replace(/[^\p{L}\p{N}]+/gu, " ")
        .trim(),
    )
    .join("|");
export const isLegacyFoodDuplicate = (food: Pick<FoodProfile, "name">) =>
  /^legacy duplicate\b/i.test(food.name.trim());

export function groupFoodProfiles(foods: FoodProfile[]) {
  const groups = new Map<string, FoodProfile[]>();
  for (const food of foods) {
    if (isLegacyFoodDuplicate(food)) continue;
    const key = food.alias?.preferredId ?? food.catalogProductKey ?? food.id;
    const group = groups.get(key);
    if (group) group.push(food);
    else groups.set(key, [food]);
  }
  const quality = (food: FoodProfile) =>
    16 * Number(food.id === food.alias?.preferredId) +
    8 * Number(food.labelPhotoIds.length > 0) +
    4 * Number(food.ingredientsComplete) +
    2 * Number(food.nutrition.basis === "label" || food.nutrition.basis === "user_confirmed") +
    Number(Boolean(food.photoId));
  return [...groups.values()].map((group) => {
    group.sort(
      (a, b) =>
        quality(b) - quality(a) || a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id),
    );
    const primary = group[0];
    if (primary.alias) group[0] = { ...primary, name: primary.alias.name };
    return group;
  });
}
// A scan or a search for a particular variant should retain that profile's
// portion and label, even when the library displays one name for the group.
export function selectGroupedFood(group: FoodProfile[], query: string) {
  const primary = group[0];
  const term = query.trim().toLowerCase();
  const scanned = group.find((food) => barcodeMatches(food.barcode, term));
  const matches = term
    ? group.filter((food) => `${food.name} ${food.brand}`.toLowerCase().includes(term))
    : [];
  const selected = scanned ?? matches[0] ?? primary;
  return selected.alias ? { ...selected, name: selected.alias.name } : selected;
}
export function blankFood(id: string, name = "New food"): z.infer<typeof foodInput> {
  return foodInput.parse({
    id,
    name,
    brand: "",
    kind: "generic",
    nutrition: {
      per: {
        amount: { value: 100, low: 100, high: 100 },
        unit: "g",
        basis: "recipe_estimate",
        notes: "Reference portion",
      },
      macros: emptyMacros(),
      micronutrients: [],
      basis: "recipe_estimate",
    },
    ingredients: [],
    sourceNote: "Nutrition not yet estimated.",
  });
}
function factor(unit: string) {
  const u = unit.toLowerCase().trim();
  return (
    (
      {
        g: ["mass", 1],
        kg: ["mass", 1000],
        oz: ["mass", 28.349523125],
        ml: ["volume", 1],
        l: ["volume", 1000],
        "us fl oz": ["volume", 29.5735295625],
        tbsp: ["volume", 14.78676478125],
        tsp: ["volume", 4.92892159375],
        cup: ["volume", 236.5882365],
      } as Record<string, [string, number]>
    )[u] || ([u, 1] as [string, number])
  );
}
export function portionRatio(
  from: { amount: Estimate | null; unit: string },
  to: { amount: Estimate | null; unit: string },
) {
  if (!from.amount || !to.amount || from.amount.value <= 0) return null;
  const a = factor(from.unit),
    b = factor(to.unit);
  return a[0] === b[0] ? (to.amount.value * b[1]) / (from.amount.value * a[1]) : null;
}
const scaled = (r: Estimate | null, n: number): Estimate | null =>
  r ? { value: round(r.value * n), low: round(r.low * n), high: round(r.high * n) } : null;
const round = (n: number) => Math.round(n * 1000) / 1000;
export function foodComponent(
  food: FoodProfile,
  amount = food.nutrition.per.amount?.value || 1,
  unit = food.nutrition.per.unit,
): MealBreakdown["components"][number] {
  const quantity = {
      amount: { value: amount, low: amount, high: amount },
      unit,
      basis: "user_confirmed" as const,
      notes: "Selected recorded portion",
    },
    ratio = portionRatio(food.nutrition.per, quantity);
  return {
    foodId: food.id,
    name: food.alias?.name ?? food.name,
    product: food.kind === "branded" ? food.brand || food.name : null,
    quantity,
    ingredients: food.ingredients.map((i) => ({
      ...i,
      quantity: { ...i.quantity, amount: ratio === null ? null : scaled(i.quantity.amount, ratio) },
    })),
    ingredients_complete: food.ingredientsComplete,
    label_ingredients: food.labelIngredients,
    label_serving: `${food.nutrition.per.amount?.value ?? "Unknown"} ${food.nutrition.per.unit}`,
    servings_consumed: ratio === null ? null : { value: ratio, low: ratio, high: ratio },
    macros: Object.fromEntries(
      Object.entries(food.nutrition.macros).map(([k, v]) => [k, ratio === null ? null : scaled(v, ratio)]),
    ) as MealBreakdown["totals"],
    micronutrients: ratio === null ? [] : scaleNutrients(food.nutrition.micronutrients, ratio),
    macro_sources: food.nutrition.macro_sources,
    macro_basis: food.nutrition.basis,
    confidence:
      food.nutrition.basis === "label" || food.nutrition.basis === "user_confirmed" ? "high" : "medium",
    notes:
      ratio === null
        ? "Portion unit does not match the saved nutrition reference; nutrition unknown until corrected."
        : food.sourceNote,
  };
}
export function resizeComponent(c: MealBreakdown["components"][number], amount: number, unit: string) {
  const quantity = {
      ...c.quantity,
      amount: { value: amount, low: amount, high: amount },
      unit,
      basis: "user_confirmed" as const,
    },
    ratio = portionRatio(c.quantity, quantity);
  return {
    ...c,
    quantity,
    macros: Object.fromEntries(
      Object.entries(c.macros).map(([k, v]) => [k, ratio === null ? null : scaled(v, ratio)]),
    ) as MealBreakdown["totals"],
    micronutrients: ratio === null ? [] : scaleNutrients(c.micronutrients || [], ratio),
    ingredients: c.ingredients.map((i) => ({
      ...i,
      quantity: { ...i.quantity, amount: ratio === null ? null : scaled(i.quantity.amount, ratio) },
    })),
    notes:
      ratio === null
        ? "Changed to an incompatible portion unit. Choose the current food profile to calculate nutrition."
        : c.notes,
  };
}
export function foodArt(name: string) {
  const s = name.toLowerCase();
  return /sauce|ketchup|mustard|syrup|dressing/.test(s)
    ? "sauce"
    : /chicken|beef|meat|fish|salmon|turkey|pork/.test(s)
      ? "protein"
      : /rice|oat|wheat|flour|bread|pasta|sugar|fiber/.test(s)
        ? "grain"
        : /milk|shake|yogurt|cheese/.test(s)
          ? "dairy"
          : /oil|butter|fat/.test(s)
            ? "oil"
            : /water|drink|juice|gatorade|red bull/.test(s)
              ? "drink"
              : "produce";
}
export function profilePhoto(
  food: Pick<FoodProfile, "photoId" | "name"> & Partial<Pick<FoodProfile, "brand" | "kind">>,
) {
  return food.photoId ? `/api/photos/${food.photoId}` : `/food-art/${foodArt(food.name)}.svg`;
}
export function recalculateIngredients(c: MealBreakdown["components"][number]) {
  const names = new Set(c.ingredients.map((i) => i.name.toLowerCase()));
  const direct = c.ingredients.filter(
    (i) => !i.part_of || i.part_of === c.name || !names.has(i.part_of.toLowerCase()),
  );
  const macros = Object.fromEntries(
    Object.keys(emptyMacros()).map((k) => {
      const key = k as keyof MealBreakdown["totals"];
      const parts = direct.map((i) => {
        const r = i.nutrition ? portionRatio(i.nutrition.per, i.quantity) : null;
        return r === null ? null : scaled(i.nutrition!.macros[key], r);
      });
      return [
        k,
        parts.length && parts.every(Boolean)
          ? parts.reduce<Estimate>(
              (n, p) => ({
                value: round(n.value + p!.value),
                low: round(n.low + p!.low),
                high: round(n.high + p!.high),
              }),
              { value: 0, low: 0, high: 0 },
            )
          : null,
      ];
    }),
  ) as MealBreakdown["totals"];
  const observations = direct.flatMap((i) => {
    const ratio = i.nutrition ? portionRatio(i.nutrition.per, i.quantity) : null;
    return ratio === null
      ? []
      : scaleNutrients(i.nutrition!.micronutrients || [], ratio).map((n) => ({
          ...normalizedNutrient(n),
          basis: i.quantity.basis === "user_confirmed" ? n.basis : ("food_estimate" as const),
        }));
  });
  const unknownD = observations.some((n) => n.nutrient === "vitamin_d" && n.form === "unspecified"),
    grouped = new Map<string, Nutrient>();
  for (const n of observations) {
    const form = n.nutrient === "vitamin_d" && unknownD ? "unspecified" : n.form,
      key = n.nutrient + ":" + form,
      prior = grouped.get(key);
    grouped.set(key, {
      ...n,
      form,
      amount: addAmounts(prior?.amount || null, n.amount),
      basis: prior && prior.basis !== n.basis ? "food_estimate" : n.basis,
      notes: "Sum of known direct ingredient amounts; missing ingredient nutrients are excluded.",
    });
  }
  return {
    ...c,
    macros,
    micronutrients: [...grouped.values()].slice(0, 64),
    macro_sources: undefined,
    macro_basis: "recipe_estimate" as const,
    notes:
      "Recalculated from direct ingredient portions. Missing amounts or nutrition stay unknown. Reinterpret this meal to estimate missing details.",
  };
}
