import { libraryFoodAliases, foodAlias } from "./food-aliases.mts";
import { and, eq, desc } from "drizzle-orm";
import { getDb } from "@/db";
import { foods, photos } from "@/db/schema";
import { foodInput, foodIdentity, blankFood, type FoodProfile } from "@/lib/foods";
import { emptyMacros, normalizeMeal, type MealBreakdown } from "@/lib/meal";
import { knownProductKey } from "./product-reconciliation.mts";
import { HttpError } from "@/lib/server";
const key = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
export function genericEstimate(name: string) {
  const n = key(name);
  let values: number[] | undefined;
  if (/chicken.*breast|^chicken$/.test(n)) values = [165, 31, 0, 3.6, 0];
  else if (/rice/.test(n)) values = [130, 2.7, 28, 0.3, 0.4];
  else if (/potato/.test(n)) values = [87, 1.9, 20, 0.1, 1.8];
  else if (/banana/.test(n)) values = [89, 1.1, 23, 0.3, 2.6];
  else if (/olive oil|peanut oil|vegetable oil/.test(n)) values = [884, 0, 0, 100, 0];
  else if (/barbecue|barbeque|bbq.*sauce/.test(n)) values = [170, 1, 40, 0.5, 1];
  else if (/^sugar$|^dextrose$/.test(n)) values = [400, 0, 100, 0, 0];
  else if (/tomato/.test(n)) values = [18, 0.9, 3.9, 0.2, 1.2];
  else if (/^onion/.test(n)) values = [40, 1.1, 9.3, 0.1, 1.7];
  else if (/^garlic/.test(n)) values = [149, 6.4, 33, 0.5, 2.1];
  else if (/^water$|^salt$/.test(n)) values = [0, 0, 0, 0, 0];
  return {
    per: {
      amount: { value: 100, low: 100, high: 100 },
      unit: "g",
      basis: "recipe_estimate" as const,
      notes: "General reference per 100 g; preparation and brand may differ.",
    },
    macros: values
      ? (Object.fromEntries(
          ["calories", "protein_g", "carbs_g", "fat_g", "fiber_g"].map((k, i) => [
            k,
            {
              value: values![i],
              low: Math.round(values![i] * 0.8 * 100) / 100,
              high: Math.round(values![i] * 1.2 * 100) / 100,
            },
          ]),
        ) as MealBreakdown["totals"])
      : emptyMacros(),
    micronutrients: [],
    basis: "recipe_estimate" as const,
  };
}
function parse(r: typeof foods.$inferSelect): FoodProfile {
  const food = foodInput.parse(JSON.parse(r.value));
  const match = foodAlias(libraryFoodAliases(r.userId), food.name, food.brand);
  return {
    ...food,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
    ...(match && { alias: { name: match.name, preferredId: match.preferredId, names: match.names } }),
  };
}
export async function listFoods(userId: string) {
  return (
    await getDb().select().from(foods).where(eq(foods.userId, userId)).orderBy(desc(foods.updatedAt))
  ).map(parse);
}
export async function readFood(userId: string, id: string) {
  const row = await getDb()
    .select()
    .from(foods)
    .where(and(eq(foods.userId, userId), eq(foods.id, id)))
    .get();
  if (!row) throw new HttpError(404, "Food not found.");
  return parse(row);
}
export async function saveFood(userId: string, payload: unknown, expectedUpdatedAt?: string) {
  const food = foodInput.parse(payload),
    db = getDb(),
    row = await db.select().from(foods).where(eq(foods.id, food.id)).get();
  if (row && row.userId !== userId) throw new HttpError(404, "Food not found.");
  if (row && expectedUpdatedAt && row.updatedAt !== expectedUpdatedAt)
    throw new HttpError(409, "This food changed elsewhere. Reopen it before saving.");
  const prior = row ? parse(row) : null;
  const sameProduct = row?.identityKey === foodIdentity(food);
  food.catalogProductKey = sameProduct ? prior?.catalogProductKey : undefined;
  food.manufacturerReference = sameProduct ? prior?.manufacturerReference : undefined;
  if (food.ingredients.some((i) => !i.foodId)) {
    const resolved = await resolveMealFoods(
      userId,
      {
        version: 1,
        portion_notes: "Profile reference",
        consumption: "planned",
        components: [
          {
            name: food.name,
            product: food.brand || null,
            quantity: food.nutrition.per,
            ingredients: food.ingredients,
            ingredients_complete: food.ingredientsComplete,
            label_ingredients: food.labelIngredients,
            label_serving: null,
            servings_consumed: null,
            macros: food.nutrition.macros,
            micronutrients: food.nutrition.micronutrients,
            macro_basis: food.nutrition.basis,
            confidence: "medium",
            notes: "",
          },
        ],
        totals: food.nutrition.macros,
        totals_complete: false,
        assumptions: [],
        memory_entry_ids: [],
      },
      null,
      [],
      { skipRoots: true },
    );
    const all = resolved.components[0].ingredients,
      names = new Set(all.map((i) => key(i.name)));
    food.ingredients = all.filter(
      (i) => !i.part_of || key(i.part_of) === key(food.name) || !names.has(key(i.part_of)),
    );
  }
  if (!row && food.kind === "generic" && Object.values(food.nutrition.macros).every((v) => v === null)) {
    const estimate = genericEstimate(food.name);
    if (Object.values(estimate.macros).some((v) => v !== null)) {
      food.nutrition = estimate;
      food.sourceNote = "General food estimate with ranges; preparation may differ.";
    }
  }
  const catalog = await listFoods(userId);
  if (catalog.some((f) => f.id !== food.id && foodIdentity(f) === foodIdentity(food)))
    throw new HttpError(409, "That food already has a profile. Select the existing item.");
  for (const id of new Set([food.photoId, ...food.labelPhotoIds].filter((s): s is string => Boolean(s)))) {
    const p = await db
      .select()
      .from(photos)
      .where(and(eq(photos.id, id), eq(photos.userId, userId)))
      .get();
    if (!p) throw new HttpError(400, "That photo is unavailable.");
  }
  const graph = new Map(catalog.map((f) => [f.id, f]));
  graph.set(food.id, { ...food, createdAt: "", updatedAt: "" });
  const visit = (id: string, path: Set<string>) => {
    if (path.has(id)) throw new HttpError(400, "Ingredients cannot contain themselves.");
    if (path.size > 12) throw new HttpError(400, "Ingredient nesting is too deep.");
    const f = graph.get(id);
    if (!f) throw new HttpError(400, "That ingredient profile is unavailable.");
    const next = new Set([...path, id]);
    for (const child of f.ingredients) if (child.foodId) visit(child.foodId, next);
  };
  visit(food.id, new Set());
  const now = new Date(Math.max(Date.now(), (row ? Date.parse(row.updatedAt) || 0 : 0) + 1)).toISOString(),
    data = {
      id: food.id,
      userId,
      identityKey: foodIdentity(food),
      value: JSON.stringify(food),
      createdAt: row?.createdAt ?? now,
      updatedAt: now,
    };
  if (row) {
    const updated = await db
      .update(foods)
      .set(data)
      .where(
        and(
          eq(foods.id, food.id),
          eq(foods.userId, userId),
          eq(foods.updatedAt, row.updatedAt),
          eq(foods.value, row.value),
        ),
      )
      .returning({ id: foods.id })
      .get();
    if (!updated) throw new HttpError(409, "This food changed elsewhere. Reopen it before saving.");
  } else await db.insert(foods).values(data);
  return parse(data);
}
async function identityId(userId: string, identity: string) {
  const bytes = new Uint8Array(
    await crypto.subtle.digest("SHA-256", new TextEncoder().encode(userId + "|" + identity)),
  ).slice(0, 16);
  bytes[6] = (bytes[6] & 15) | 0x50;
  bytes[8] = (bytes[8] & 63) | 0x80;
  const h = [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
export async function resolveMealFoods(
  userId: string,
  input: unknown,
  photoId: string | null = null,
  labelPhotoIds: string[] = [],
  options: { skipRoots?: boolean; normalizeNames?: boolean } = {},
) {
  const meal = normalizeMeal(input),
    db = getDb(),
    catalog = await listFoods(userId),
    byKey = new Map(catalog.map((f) => [foodIdentity(f), f])),
    byId = new Map(catalog.map((f) => [f.id, f])),
    fresh = new Map<string, FoodProfile>();
  // Ownership is checked even for photos which will not be assigned to a tile.
  for (const id of new Set([photoId, ...labelPhotoIds].filter((v): v is string => Boolean(v)))) {
    const p = await db
      .select()
      .from(photos)
      .where(and(eq(photos.id, id), eq(photos.userId, userId)))
      .get();
    if (!p) throw new HttpError(400, "That photo is unavailable.");
  }
  const aliases = libraryFoodAliases(userId);
  const normalizeNames = options.normalizeNames ?? true;
  const get = async (
    value: Omit<FoodProfile, "id" | "createdAt" | "updatedAt">,
    id?: string,
  ): Promise<FoodProfile> => {
    if (id) {
      const f = byId.get(id);
      if (!f) throw new HttpError(400, "That food profile is unavailable.");
      return f;
    }
    const identity = foodIdentity(value),
      existing = byKey.get(identity);
    if (existing) return existing;
    const fid = await identityId(userId, identity),
      now = new Date().toISOString();
    const f = { ...foodInput.parse({ ...value, id: fid }), createdAt: now, updatedAt: now };
    byKey.set(identity, f);
    byId.set(fid, f);
    fresh.set(fid, f);
    return f;
  };
  const productGroups = new Map<string, FoodProfile[]>();
  for (const food of catalog) {
    const product = food.catalogProductKey ?? knownProductKey(food);
    if (product) productGroups.set(product, [...(productGroups.get(product) ?? []), food]);
  }
  const linkKnownFood = (item: { name: string; product?: string | null; foodId?: string }) => {
    const group = foodAlias(aliases, item.name, item.product);
    const explicit = item.foodId ? byId.get(item.foodId) : undefined;
    if (item.foodId && !explicit) return;
    if (explicit) {
      if (
        normalizeNames &&
        explicit.alias &&
        (explicit.alias.preferredId === group?.preferredId || key(item.name) === key(explicit.name))
      )
        item.name = explicit.alias.name;
      return;
    }
    if (group) {
      const preferred = byId.get(group.preferredId);
      if (preferred?.alias?.preferredId === group.preferredId) {
        // A known product variant keeps its label and serving inside the shared group.
        const variants = catalog.filter(
          (food) =>
            food.alias?.preferredId === group.preferredId &&
            item.product &&
            key(food.brand) === key(item.product) &&
            (food.manufacturerReference || food.barcode || food.catalogProductKey),
        );
        const variant =
          variants.find((food) => key(food.name) === key(item.name)) ??
          (variants.length === 1 ? variants[0] : undefined);
        item.foodId = (variant ?? preferred).id;
        item.name = group.name;
        return;
      }
    }
    if (item.product) {
      const probe = {
        ...blankFood(crypto.randomUUID(), item.name),
        brand: item.product,
        kind: "branded" as const,
      };
      const product = knownProductKey(probe);
      const matches = product ? productGroups.get(product) : undefined;
      if (matches?.length) {
        const exact = byKey.get(foodIdentity(probe));
        const [preferred] = [...matches].sort(
          (a, b) => Number(Boolean(b.manufacturerReference)) - Number(Boolean(a.manufacturerReference)),
        );
        const food = exact ?? preferred;
        item.foodId = food.id;
        item.name = food.alias?.name ?? food.name;
      }
    }
  };
  for (const c of meal.components) {
    const names = new Map<string, string>();
    const resolveName = (item: { name: string; product?: string | null; foodId?: string }) => {
      const original = key(item.name);
      linkKnownFood(item);
      if (original !== key(item.name)) names.set(original, item.name);
    };
    if (!options.skipRoots) resolveName(c);
    for (const i of c.ingredients) resolveName(i);
    for (const i of c.ingredients) if (i.part_of) i.part_of = names.get(key(i.part_of)) ?? i.part_of;
    const local = new Map<string, FoodProfile>();
    for (const i of c.ingredients) {
      const f = await get(
        {
          ...blankFood(crypto.randomUUID(), i.name),
          name: i.name,
          brand: i.product || "",
          kind: i.product ? "branded" : "generic",
          nutrition: i.nutrition || genericEstimate(i.name),
          possibleTriggers: i.possible_triggers,
          sourceNote: i.nutrition
            ? "Recorded ingredient reference; estimates retain their uncertainty."
            : "General ingredient estimate; product-specific amounts require a readable label.",
        },
        i.foodId,
      );
      i.foodId = f.id;
      if (normalizeNames && !f.alias && key(i.name) === key(f.name)) i.name = f.name;
      local.set(key(i.name), f);
    }
    // Build named nested foods (e.g. barbecue sauce -> tomato, sugar) once.
    for (const i of c.ingredients) {
      const f = local.get(key(i.name));
      if (!f || !fresh.has(f.id)) continue;
      const children = c.ingredients.filter(
        (child) => child !== i && key(child.part_of || "") === key(i.name) && child.foodId !== f.id,
      );
      f.ingredients = children.map((child) => ({
        ...child,
        quantity: {
          ...child.quantity,
          amount: null,
          notes: "Subingredient amount is not established for this reference portion.",
        },
      }));
      f.ingredientsComplete = false;
    }
    if (options.skipRoots) continue;
    const rootChildren = c.ingredients.filter(
      (i) =>
        !i.part_of ||
        key(i.part_of) === key(c.name) ||
        key(i.part_of) === key(c.product || "") ||
        !local.has(key(i.part_of)),
    );
    const f = await get(
      {
        ...blankFood(crypto.randomUUID(), c.name),
        name: c.name,
        brand: c.product || "",
        kind: c.product ? "branded" : rootChildren.length > 1 ? "recipe" : "generic",
        photoId: meal.components.length === 1 ? photoId : null,
        labelPhotoIds: meal.components.length === 1 ? labelPhotoIds : [],
        nutrition: {
          per: c.quantity,
          macros: c.macros,
          micronutrients: c.micronutrients || [],
          basis: c.macro_basis,
          macro_sources: c.macro_sources,
        },
        ingredients: rootChildren,
        labelIngredients: c.label_ingredients,
        ingredientsComplete: c.ingredients_complete,
        sourceNote:
          c.macro_basis === "label"
            ? "Readable product label; serving reference recorded below."
            : "Recorded food estimate. Quantities and nutrition may be approximate.",
      },
      c.foodId,
    );
    c.foodId = f.id;
    if (normalizeNames && !f.alias && key(c.name) === key(f.name)) c.name = f.name;
  }
  // Detect malformed AI parent cycles before retaining profiles.
  const graph = new Map([...byId, ...fresh]);
  const visit = (id: string, path: Set<string>) => {
    if (path.has(id))
      throw new HttpError(400, "Ingredient hierarchy contains a cycle. Correct its parent ingredients.");
    if (path.size > 12) throw new HttpError(400, "Ingredient nesting is too deep.");
    const f = graph.get(id);
    for (const child of f?.ingredients || []) if (child.foodId) visit(child.foodId, new Set([...path, id]));
  };
  for (const f of fresh.values()) visit(f.id, new Set());
  const writes = [...fresh.values()].map((f) =>
    db
      .insert(foods)
      .values({
        id: f.id,
        userId,
        identityKey: foodIdentity(f),
        value: JSON.stringify(foodInput.parse(f)),
        createdAt: f.createdAt,
        updatedAt: f.updatedAt,
      })
      .onConflictDoNothing(),
  );
  if (writes.length) await db.batch([writes[0], ...writes.slice(1)]);
  return meal;
}
