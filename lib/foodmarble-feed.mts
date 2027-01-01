import type { DatabaseSync } from "node:sqlite";
import { z } from "zod/v3";

export const feedRequest = z
  .object({
    journalAfter: z.object({ updated: z.string().datetime(), id: z.string().uuid() }).strict().nullable(),
  })
  .strict();

const basis = z.enum(["label", "user_confirmed", "photo_estimate", "recipe_estimate", "previous_meal"]);
const part = z.object({
  name: z.string().trim().min(1).max(200),
  foodId: z.string().uuid().optional(),
  product: z.string().max(200).nullish(),
  quantity: z
    .object({
      basis: basis.optional(),
      amount: z.object({ value: z.number().nonnegative() }).nullish(),
      unit: z.string().max(60),
    })
    .optional(),
});
const ingredient = part.extend({
  part_of: z.string().max(160).nullish(),
  evidence: basis.optional(),
  confidence: z.enum(["high", "medium", "low"]).optional(),
});
const profile = z.object({
  brand: z.string().max(200).optional(),
  labelIngredients: z.string().max(5000).nullish(),
  ingredients: z.array(ingredient).max(60),
});
const detailsSchema = z.object({
  symptoms: z.array(z.string().trim().max(50)).optional(),
  severity: z.number().int().min(0).max(10).optional(),
  ingredients: z.array(z.string().max(200)).optional(),
  meal: z
    .object({
      consumption: z.enum(["confirmed", "partial", "planned", "unknown"]),
      components: z.array(
        part.extend({
          label_serving: z.string().nullish(),
          servings_consumed: z.object({ value: z.number().nonnegative() }).nullish(),
          ingredients_complete: z.boolean(),
          ingredients: z.array(ingredient),
          label_ingredients: z.string().max(5000).nullish(),
        }),
      ),
    })
    .optional(),
});

function portion(p: z.infer<typeof part>) {
  return { name: p.name, amount: p.quantity?.amount?.value ?? null, unit: p.quantity?.unit ?? "" };
}

// Send only the numeric mass. Serving labels may include unrelated text.
function servingMass(label?: string | null, servings?: { value: number } | null) {
  const matches = [...(label ?? "").matchAll(/(?:^|[ (])(\d+(?:\.\d+)?)\s*(?:g|grams?)\b/gi)];
  if (matches.length !== 1 || !servings?.value) return null;
  const mass = Number(matches[0][1]) * servings.value;
  return mass > 0 && mass <= 100000 ? mass : null;
}

// Only look up explicitly linked foods owned by this journal. Profiles are
// reference material, never a claim that one reference serving was consumed.
function profileReader(db: DatabaseSync, owner: string) {
  const cache = new Map<string, z.infer<typeof profile> | undefined>();
  let query: ReturnType<DatabaseSync["prepare"]> | undefined;
  return (id?: string) => {
    if (!id) return;
    if (!cache.has(id)) {
      query ??= db.prepare("SELECT value FROM foods WHERE id=? AND user_id=?");
      const row = query.get(id, owner);
      let value;
      if (row) {
        try {
          value = profile.safeParse(JSON.parse(String(row.value))).data;
        } catch {
          /* Ignore malformed optional references. */
        }
      }
      cache.set(id, value);
    }
    return cache.get(id);
  };
}

function mealPart(
  c: NonNullable<z.infer<typeof detailsSchema>["meal"]>["components"][number],
  read: ReturnType<typeof profileReader>,
) {
  const saved = read(c.foodId);
  const hints = c.ingredients.map((i) => ({
    ...portion(i),
    product: i.product,
    parent: i.part_of,
    evidence: i.evidence,
    basis: i.quantity?.basis,
    confidence: i.confidence,
  }));
  // A separate field keeps unquantified, incomplete or nested lists away
  // from legacy clients that assume each ingredient is a whole portion.
  const references: { parent: string; name: string; evidence?: string }[] = [];
  const seen = new Set<string>();
  function visit(parent: string, id?: string, depth = 0) {
    if (!id || depth >= 4 || seen.has(id) || references.length >= 60) return;
    seen.add(id);
    for (const child of read(id)?.ingredients ?? []) {
      if (references.length >= 60) break;
      if (child.quantity?.amount?.value === 0) continue;
      references.push({ parent, name: child.name, evidence: child.evidence });
      visit(child.name, child.foodId, depth + 1);
    }
  }
  if (!c.ingredients_complete) visit(c.name, c.foodId);
  for (const i of c.ingredients) if (i.quantity?.amount?.value !== 0) visit(i.name, i.foodId);
  return {
    ...portion(c),
    servingGrams: servingMass(c.label_serving, c.servings_consumed),
    ingredients: c.ingredients_complete ? c.ingredients.map(portion) : [],
    composition: {
      product: c.product || saved?.brand || null,
      basis: c.quantity?.basis,
      complete: c.ingredients_complete,
      hints,
      references,
      label:
        c.label_ingredients?.trim() || (!c.ingredients_complete && saved?.labelIngredients?.trim()) || null,
    },
  };
}

function project(row: Record<string, unknown>, read: ReturnType<typeof profileReader>) {
  const details = detailsSchema.parse(JSON.parse(String(row.details)));
  const base = {
    id: String(row.id),
    created: Date.parse(String(row.created_at)),
    occurred: Date.parse(String(row.occurred_at)),
  };
  const title = String(row.title).trim();
  if (row.kind === "symptom") {
    const labels = details.symptoms?.filter(Boolean) ?? [];
    if (!labels.length && title.length <= 50 && !/^(symptoms?|how you.re feeling)$/i.test(title))
      labels.push(title);
    return labels.length ? { ...base, kind: "symptom", labels, severity: details.severity ?? null } : null;
  }
  const meal = details.meal;
  if (meal && !["confirmed", "partial"].includes(meal.consumption)) return null;
  const parts = meal?.components.map((c) => mealPart(c, read)) ?? [];
  if (!parts.length) {
    const names = details.ingredients?.filter((name) => name.trim()) ?? [];
    if (!names.length && !/^(meal|snack|meal or snack)$/i.test(title)) names.push(title);
    for (const name of names)
      parts.push(mealPart({ name, ingredients_complete: false, ingredients: [] }, read));
  }
  return parts.length ? { ...base, kind: "meal", title, parts, sharedPlan: true } : null;
}

// The activation floor is set on the server. A client cannot request older history.
// Page by modification time so confirmation after a planned meal is picked up.
export function journalFeed(
  db: DatabaseSync,
  owner: string,
  start: string,
  after: z.infer<typeof feedRequest>["journalAfter"],
) {
  const floor = z.string().datetime().parse(start);
  const rows = db
    .prepare(
      `SELECT id, kind, title, occurred_at, created_at, updated_at, details
    FROM entries WHERE user_id=? AND kind IN ('meal','symptom') AND created_at>=?
      AND coalesce(json_extract(details,'$.source'),'')<>'foodmarble'
      AND (updated_at,id)>(?,?) ORDER BY updated_at,id LIMIT 21`,
    )
    .all(owner, floor, after?.updated ?? floor, after?.id ?? "");
  const page = rows.slice(0, 20);
  const last = page.at(-1);
  const read = profileReader(db, owner);
  return {
    entries: page.map((row) => project(row, read)).filter(Boolean),
    more: rows.length > 20,
    cursor: last ? { updated: last.updated_at, id: last.id } : after,
  };
}
