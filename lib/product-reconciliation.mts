import { z } from "zod/v3";
import { foodInput, portionRatio } from "./foods.ts";
import { emptyMacros, macroKeys } from "./meal.ts";
import { nutrientDefinitions, scaleNutrients, type NutrientKey } from "./nutrients.ts";

type Food = z.infer<typeof foodInput>;
type Nutrition = Food["nutrition"];
type Identity = Pick<Food, "brand" | "name">;
const normalize = (value: string) =>
  value
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
const bareName = (name: string, brand: string) =>
  name.startsWith(brand + " ") ? name.slice(brand.length + 1) : name;
const range = (value: number) => ({ value, low: value, high: value });
const withoutPackSize = (value: string) =>
  value
    .replace(
      /\b(?:\d+\s*(?:pk|pack|count|ct)\s+)?\d+(?:[.,]\d+)?\s*(?:fl\.?\s*oz|oz|ml|g|liters?)\b(?:\s+(?:cans?|bottles?|bags?))?\s*$/i,
      "",
    )
    .replace(/[\s/(-]+$/, "");
const unresolved =
  /\b(?:legacy duplicate|(?:flavor|variety|product|brand) (?:unspecified|unknown|unconfirmed|unverified)|unknown brand|exact flavor|exact product)\b/i;
const eligible = (food: Food) =>
  food.kind === "branded" &&
  Boolean(normalize(food.brand) && normalize(food.name)) &&
  !unresolved.test(normalize(`${food.brand} ${food.name}`));
export const knownProductKey = (food: Food) =>
  eligible(food) && food.barcode ? "off-" + food.barcode.padStart(14, "0") : undefined;

const product = z.object({
  code: z.string().regex(/^\d{8,14}$/),
  brands: z.array(z.string()).default([]),
  product_name: z.string().optional(),
  product_name_en: z.string().optional(),
  countries: z.array(z.string()).default([]),
  lang: z.string().optional(),
  obsolete: z.boolean().optional(),
  states: z.array(z.string()).default([]),
  ingredients_text: z.string().optional(),
  ingredients_text_en: z.string().optional(),
  image_front_url: z.unknown().optional(),
  product_quantity_unit: z.string().optional(),
  serving_quantity_unit: z.string().optional(),
  nutriments: z.record(z.unknown()).default({}),
});
const searchResult = z.object({
  hits: z.array(z.unknown()),
  page_count: z.number(),
  timed_out: z.boolean(),
});

const macroFields = {
  calories: "energy-kcal",
  protein_g: "proteins",
  carbs_g: "carbohydrates",
  fat_g: "fat",
  fiber_g: "fiber",
};
const nutrientFields = {
  saturated_fat_g: "saturated-fat",
  trans_fat_g: "trans-fat",
  cholesterol: "cholesterol",
  added_sugars_g: "added-sugars",
  sugars_g: "sugars",
  caffeine: "caffeine",
  sodium: "sodium",
  calcium: "calcium",
  iron: "iron",
  magnesium: "magnesium",
  potassium: "potassium",
  phosphorus: "phosphorus",
  zinc: "zinc",
  selenium: "selenium",
  iodine: "iodine",
  chloride: "chloride",
  copper: "copper",
  manganese: "manganese",
  choline: "choline",
  vitamin_d: "vitamin-d",
  vitamin_e: "vitamin-e",
  vitamin_c: "vitamin-c",
  vitamin_k: "vitamin-k",
  vitamin_b1: "vitamin-b1",
  vitamin_b2: "vitamin-b2",
  vitamin_b5: "pantothenic-acid",
  vitamin_b6: "vitamin-b6",
  vitamin_b12: "vitamin-b12",
  biotin: "biotin",
} satisfies Partial<Record<NutrientKey, string>>;

const sourceName = "Open Food Facts";
export const catalogUserAgent = "Digest/1.0 (https://github.com/btesser/digest-oss)";
type ProductDetails = {
  key?: string;
  manufacturer?: boolean;
  source: string;
  url: string;
  ingredients: string | null;
  ingredientSourceUrl?: string;
  nutrition: Nutrition | null;
  nutritionUrl?: string;
  photoUrl?: URL;
  photoProductUrl?: string;
  photoCredit?: string;
};

export function needsProductDetails(food: Food) {
  return (
    eligible(food) &&
    ((!food.ingredientsComplete && !food.labelIngredients?.trim()) ||
      macroKeys.some((key) => food.nutrition.macros[key] === null) ||
      food.nutrition.micronutrients.length === 0)
  );
}

export function needsProductPhoto(food: Food) {
  return eligible(food) && !food.photoId;
}

export async function lookupProductDetails(
  food: Identity,
  fetchProduct: typeof fetch = fetch,
): Promise<ProductDetails | null> {
  const brand = normalize(food.brand);
  const name = bareName(normalize(withoutPackSize(food.name)), brand);
  if (!name || unresolved.test(`${brand} ${name}`)) return null;

  const brandTag = `brands:"xx:${brand.replaceAll(" ", "-")}"`;
  const storedBrandTag = `brands:${JSON.stringify("xx:" + food.brand.trim())}`;
  const url = new URL("https://search.openfoodfacts.org/search");
  url.search = new URLSearchParams({
    q: `"${name}" AND (${brandTag} OR ${storedBrandTag}) AND countries:"en:united-states"`,
    langs: "en",
    page_size: "50",
    fields: Object.keys(product.shape).join(","),
  }).toString();

  const response = await fetchProduct(url, {
    headers: { "User-Agent": catalogUserAgent },
    redirect: "error",
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw new Error(`${sourceName} search failed (HTTP ${response.status})`);
  const result = searchResult.parse(await response.json());
  if (result.timed_out) throw new Error(`${sourceName} search timed out`);
  if (result.page_count > 1) return null;

  const matches = new Map<string, z.infer<typeof product>>();
  for (const hit of result.hits) {
    const parsed = product.safeParse(hit);
    if (!parsed.success) continue;
    const item = parsed.data;
    const names = [item.product_name_en, item.lang === "en" ? item.product_name : undefined];
    const brands = item.brands.map((value) => normalize(value.replace(/^[^:]+:/, "")));
    const exact =
      brands.includes(brand) &&
      names.some((value) => value && bareName(normalize(withoutPackSize(value)), brand) === name);
    if (!item.obsolete && item.countries.includes("en:united-states") && exact) {
      const gtin = item.code.padStart(14, "0");
      const previous = matches.get(gtin);
      if (!previous || catalogCompleteness(item) > catalogCompleteness(previous)) matches.set(gtin, item);
    }
  }
  if (!matches.size) return null;
  const [item] = matches.values();
  const transcript = (
    item.ingredients_text_en || (item.lang === "en" ? item.ingredients_text : "")
  )?.trim();
  const ingredients =
    transcript && transcript.length <= 5000 && item.states.includes("en:ingredients-completed")
      ? transcript
      : null;
  const productUrl = `https://us.openfoodfacts.org/product/${item.code}`;
  if (matches.size > 1) {
    // Match the named package variant for each result before using a photo.
    // Distinct barcodes can carry different label data.
    const withPhoto = [...matches.values()]
      .filter((match) => frontPhotoUrl(match.code, match.image_front_url))
      .sort((a, b) => a.code.localeCompare(b.code))[0];
    const withoutSize = [...matches.values()].filter((match) => {
      const title = (match.product_name_en || match.product_name || "").trim();
      return title === withoutPackSize(title);
    });
    if (!withPhoto || withoutSize.length > 1) return null;
    return {
      source: sourceName + " (ODbL)",
      url: `https://us.openfoodfacts.org/product/${withPhoto.code}`,
      ingredients: null,
      nutrition: null,
      photoUrl: frontPhotoUrl(withPhoto.code, withPhoto.image_front_url),
    };
  }
  return {
    key: `off-${item.code.padStart(14, "0")}`,
    source: sourceName + " (ODbL)",
    url: productUrl,
    ingredients,
    nutrition: catalogNutrition(item),
    photoUrl: frontPhotoUrl(item.code, item.image_front_url),
  };
}

function catalogCompleteness(item: z.infer<typeof product>) {
  return (
    Number(Boolean(frontPhotoUrl(item.code, item.image_front_url))) +
    Number(Boolean(item.ingredients_text_en || item.ingredients_text)) +
    Number(Object.keys(item.nutriments).length > 0)
  );
}

function frontPhotoUrl(code: string, value: unknown) {
  if (typeof value !== "string") return;
  const url = URL.parse(value);
  const folder = code.length === 8 ? code : code.replace(/^(\d{3})(\d{3})(\d{3})(\d+)$/, "$1/$2/$3/$4");
  const pathname = `/images/products/${folder}/`;
  if (
    url?.origin === "https://images.openfoodfacts.org" &&
    !url.username &&
    !url.password &&
    !url.search &&
    !url.hash &&
    url.pathname.startsWith(pathname) &&
    /^front_[a-z]{2}\.\d+\.400\.jpg$/.test(url.pathname.slice(pathname.length))
  ) {
    return url;
  }
}

export function matchesSavedProductSource(food: Food, details: ProductDetails) {
  const previousSource = food.sourceNote.match(/^Product data from .+? (https:\/\/\S+)$/m)?.[1];
  return !previousSource || previousSource === details.url;
}

function catalogNutrition(item: z.infer<typeof product>): Nutrition | null {
  // The provider uses the same suffix for per-100-g solids and per-100-mL liquids.
  const units = [item.product_quantity_unit, item.serving_quantity_unit].map((unit) => unit?.toLowerCase());
  const hasMass = units.includes("g");
  const hasVolume = units.includes("ml");
  if (hasMass === hasVolume) return null;
  const value = (key: string) => {
    const element = item.nutriments[`${key}_100g`];
    return typeof element === "number" && Number.isFinite(element) && element >= 0 && element <= 100000
      ? element
      : null;
  };
  const macros = emptyMacros() as Nutrition["macros"];
  for (const key of macroKeys) {
    const amount = value(macroFields[key]);
    if (amount !== null) macros[key] = range(amount);
  }
  const micronutrients: Nutrition["micronutrients"] = [];
  for (const nutrient of Object.keys(nutrientFields) as (keyof typeof nutrientFields)[]) {
    const amount = value(nutrientFields[nutrient]);
    if (amount === null) continue;
    const { unit } = nutrientDefinitions[nutrient];
    const multiplier = unit === "mcg" ? 1e6 : unit === "mg" ? 1000 : 1;
    micronutrients.push({
      nutrient,
      unit,
      amount: range(Number((amount * multiplier).toPrecision(12))),
      form: "unspecified",
      basis: "label",
      notes: sourceName,
    });
  }
  if (!micronutrients.length && macroKeys.every((key) => macros[key] === null)) return null;
  return {
    per: { amount: range(100), unit: hasVolume ? "mL" : "g", basis: "label", notes: sourceName },
    basis: "label",
    macros,
    micronutrients,
  };
}

export function addProductDetails(food: Food, details: ProductDetails): Food | null {
  const reference =
    details.manufacturer && details.nutrition
      ? foodInput.shape.manufacturerReference.parse({
          source: details.source,
          url: details.nutritionUrl ?? details.url,
          nutrition: details.nutrition,
        })
      : undefined;
  const newReference =
    reference && JSON.stringify(reference) !== JSON.stringify(food.manufacturerReference);
  const canFill = matchesSavedProductSource(food, details);
  const hasIngredients = food.ingredientsComplete || Boolean(food.labelIngredients?.trim());
  const ingredients = hasIngredients || !canFill ? null : details.ingredients;
  const nutrition = canFill && details.nutrition ? fillNutrition(food.nutrition, details.nutrition) : null;
  if (!ingredients && !nutrition && !newReference) return null;

  const source = `Product data from ${details.source} ${details.url}`;
  const note = food.sourceNote === "Nutrition not yet estimated." && nutrition ? "" : food.sourceNote;
  const sources = [source];
  if (ingredients && details.ingredientSourceUrl)
    sources.push(`Ingredient list from Open Food Facts (ODbL) ${details.ingredientSourceUrl}`);
  const additional = sources.filter((line) => !note.includes(line)).join("\n");
  return foodInput.parse({
    ...food,
    nutrition: nutrition ?? food.nutrition,
    manufacturerReference: reference ?? food.manufacturerReference,
    labelIngredients: ingredients ?? food.labelIngredients,
    ingredientsComplete: food.ingredientsComplete || Boolean(ingredients),
    sourceNote: !additional
      ? note
      : [note.slice(0, 1500 - additional.length - 1), additional].filter(Boolean).join("\n"),
  });
}

function fillNutrition(existing: Nutrition, incoming: Nutrition): Nutrition | null {
  const hasRecordedAmounts =
    existing.micronutrients.length > 0 || macroKeys.some((key) => existing.macros[key] !== null);
  if (!hasRecordedAmounts && existing.per.basis !== "user_confirmed" && existing.per.basis !== "label")
    return incoming;
  const estimated = (basis?: string) => basis !== "label" && basis !== "user_confirmed";
  const canReplaceEstimate =
    estimated(existing.per.basis) &&
    estimated(existing.basis) &&
    macroKeys.every(
      (key) =>
        existing.macros[key] === null ||
        (estimated(existing.macro_sources?.[key]) && incoming.macros[key] !== null),
    ) &&
    existing.micronutrients.every(
      (n) =>
        n.basis === "food_estimate" &&
        incoming.micronutrients.some((m) => m.nutrient === n.nutrient && m.form === n.form),
    );
  if (canReplaceEstimate) return incoming;
  const ratio = portionRatio(incoming.per, existing.per);
  if (ratio === null || ratio <= 0) return null;

  const macros = { ...existing.macros };
  const macroSources = { ...existing.macro_sources };
  let addedMacro = false;
  for (const key of macroKeys) {
    const amount = incoming.macros[key];
    if (macros[key] !== null || amount === null || amount.value * ratio > 100000) continue;
    macros[key] = range(Number((amount.value * ratio).toPrecision(12)));
    macroSources[key] = "label";
    addedMacro = true;
  }
  const knownNutrients = new Set(existing.micronutrients.map((n) => n.nutrient));
  const additional = scaleNutrients(
    incoming.micronutrients.filter((n) => !knownNutrients.has(n.nutrient)),
    ratio,
  )
    .filter((n) => n.amount.value <= 1e12)
    .slice(0, 40 - existing.micronutrients.length);
  if (!addedMacro && !additional.length) return null;
  return {
    ...existing,
    macros,
    macro_sources: macroSources,
    micronutrients: [...existing.micronutrients, ...additional],
  };
}
