import { z } from "zod/v3";
// Canonical mass units only. Vitamin D has its own IU conversion; activity units
// for enzymes or other vitamins must never be treated as mass.
export const nutrientDefinitions = {
  calories: { label: "Energy", unit: "kcal" },
  protein_g: { label: "Protein", unit: "g" },
  carbs_g: { label: "Carbohydrate", unit: "g" },
  fat_g: { label: "Fat", unit: "g" },
  fiber_g: { label: "Fiber", unit: "g" },
  saturated_fat_g: { label: "Saturated fat", unit: "g" },
  trans_fat_g: { label: "Trans fat", unit: "g" },
  cholesterol: { label: "Cholesterol", unit: "mg" },
  added_sugars_g: { label: "Added sugars", unit: "g" },
  vitamin_a_rae: { label: "Vitamin A (RAE)", unit: "mcg" },
  vitamin_e: { label: "Vitamin E", unit: "mg" },
  niacin_ne: { label: "Niacin (NE)", unit: "mg" },
  vitamin_b5: { label: "Pantothenic acid", unit: "mg" },
  biotin: { label: "Biotin", unit: "mcg" },
  folate_dfe: { label: "Folate (DFE)", unit: "mcg" },
  chloride: { label: "Chloride", unit: "mg" },
  sugars_g: { label: "Sugars", unit: "g" },
  caffeine: { label: "Caffeine", unit: "mg" },
  vitamin_d: { label: "Vitamin D", unit: "mcg" },
  vitamin_c: { label: "Vitamin C", unit: "mg" },
  vitamin_b1: { label: "Vitamin B1", unit: "mg" },
  vitamin_b2: { label: "Vitamin B2", unit: "mg" },
  vitamin_b6: { label: "Vitamin B6", unit: "mg" },
  vitamin_b12: { label: "Vitamin B12", unit: "mcg" },
  vitamin_k: { label: "Vitamin K", unit: "mcg" },
  calcium: { label: "Calcium", unit: "mg" },
  magnesium: { label: "Magnesium", unit: "mg" },
  iron: { label: "Iron", unit: "mg" },
  zinc: { label: "Zinc", unit: "mg" },
  sodium: { label: "Sodium", unit: "mg" },
  potassium: { label: "Potassium", unit: "mg" },
  selenium: { label: "Selenium", unit: "mcg" },
  iodine: { label: "Iodine", unit: "mcg" },
  choline: { label: "Choline", unit: "mg" },
  phosphorus: { label: "Phosphorus", unit: "mg" },
  copper: { label: "Copper", unit: "mg" },
  manganese: { label: "Manganese", unit: "mg" },
  creatine: { label: "Creatine", unit: "g" },
  water_g: { label: "Water", unit: "g" },
  sugar_alcohols_g: { label: "Sugar alcohols", unit: "g" },
  alcohol_g: { label: "Alcohol", unit: "g" },
  mono_fat_g: { label: "Monounsaturated fat", unit: "g" },
  poly_fat_g: { label: "Polyunsaturated fat", unit: "g" },
  omega_3_g: { label: "Omega-3", unit: "g" },
  omega_6_g: { label: "Omega-6", unit: "g" },
  epa: { label: "EPA", unit: "mg" },
  dha: { label: "DHA", unit: "mg" },
  ala_g: { label: "Alpha-linolenic acid", unit: "g" },
  soluble_fiber_g: { label: "Soluble fiber", unit: "g" },
  insoluble_fiber_g: { label: "Insoluble fiber", unit: "g" },
  starch_g: { label: "Starch", unit: "g" },
  lactose_g: { label: "Lactose", unit: "g" },
  fructose_g: { label: "Fructose", unit: "g" },
  glucose_g: { label: "Glucose in food", unit: "g" },
  sucrose_g: { label: "Sucrose", unit: "g" },
  chromium: { label: "Chromium", unit: "mcg" },
  molybdenum: { label: "Molybdenum", unit: "mcg" },
  fluoride: { label: "Fluoride", unit: "mg" },
  leucine_g: { label: "Leucine", unit: "g" },
  lysine_g: { label: "Lysine", unit: "g" },
} as const;
export const nutrientKeys = Object.keys(nutrientDefinitions) as (keyof typeof nutrientDefinitions)[];
export type NutrientKey = (typeof nutrientKeys)[number];
const range = z
  .object({
    value: z.number().finite().nonnegative().max(1e12),
    low: z.number().finite().nonnegative().max(1e12),
    high: z.number().finite().nonnegative().max(1e12),
  })
  .refine((x) => x.low <= x.value && x.value <= x.high, "Amount must lie within its range");
export const nutrientInput = z
  .object({
    nutrient: z.enum(nutrientKeys as [NutrientKey, ...NutrientKey[]]),
    amount: range,
    unit: z.enum(["g", "mg", "mcg", "IU", "kcal"]),
    form: z.enum(["d2", "d3", "unspecified"]).default("unspecified"),
    basis: z.enum(["label", "user_confirmed", "food_estimate", "previous_meal"]),
    notes: z.string().max(400).default(""),
  })
  .superRefine((n, ctx) => {
    if (n.unit === "IU" && n.nutrient !== "vitamin_d")
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "IU conversion is supported only for vitamin D",
      });
    if ((n.unit === "kcal") !== (n.nutrient === "calories"))
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Energy uses kcal; other nutrients use mass units",
      });
    if (n.form !== "unspecified" && n.nutrient !== "vitamin_d")
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "D2/D3 forms apply only to vitamin D" });
  });
export const nutrientListInput = z
  .array(nutrientInput)
  .max(64)
  .superRefine((items, ctx) => {
    // One total per nutrient, or separate D2 and D3. Never total D plus its subforms.
    const seen = new Set<string>();
    for (const n of items) {
      const key = n.nutrient + ":" + n.form;
      if (seen.has(key)) ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Duplicate nutrient" });
      seen.add(key);
    }
    if (
      items.some((n) => n.nutrient === "vitamin_d" && n.form === "unspecified") &&
      items.filter((n) => n.nutrient === "vitamin_d").length > 1
    )
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Use total vitamin D OR separate D2/D3 values, not both",
      });
  });
export type Nutrient = z.infer<typeof nutrientInput>;
export type Amount = Nutrient["amount"];
const precise = (n: number) => Number(n.toPrecision(12));
export function normalizedNutrient(n: Nutrient): Nutrient {
  const target = nutrientDefinitions[n.nutrient].unit;
  const mass = { g: 1e6, mg: 1000, mcg: 1 };
  const factor =
    n.unit === "IU" ? 1 / 40 : n.unit === "kcal" ? 1 : mass[n.unit] / mass[target as keyof typeof mass];
  return {
    ...n,
    unit: target,
    amount: {
      value: precise(n.amount.value * factor),
      low: precise(n.amount.low * factor),
      high: precise(n.amount.high * factor),
    },
  };
}
export function scaleNutrients(items: Nutrient[], count: number) {
  return items.map((n) => ({
    ...n,
    amount: {
      value: precise(n.amount.value * count),
      low: precise(n.amount.low * count),
      high: precise(n.amount.high * count),
    },
  }));
}
export function addAmounts(a: Amount | null, b: Amount): Amount {
  return a
    ? { value: precise(a.value + b.value), low: precise(a.low + b.low), high: precise(a.high + b.high) }
    : { ...b };
}
export function nutrientAmountLabel(a: Amount | null, unit: string) {
  if (!a) return "Unknown";
  const f = (n: number) => new Intl.NumberFormat("en-US", { maximumSignificantDigits: 5 }).format(n);
  return `${f(a.value)} ${unit}${a.low !== a.high ? ` (${f(a.low)}–${f(a.high)})` : ""}`;
}
export const nutrientProfileInput = z.object({
  unitName: z.string().trim().min(1).max(60),
  nutrients: nutrientListInput,
  derivedFromDose: z.boolean().default(false),
});
export type NutrientProfile = z.infer<typeof nutrientProfileInput>;
