import { readFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod/v3";
import type { MealBreakdown } from "./meal.ts";

// Keep personal shorthand out of the shared product catalog. Only exact
// name/product pairs confirmed for this journal may share an identity.
const label = z.string().trim().min(1).max(180);
const foodGroup = z.object({
  name: label,
  names: z.array(label),
  products: z.array(z.string().trim().max(200)),
});
const libraryGroup = foodGroup.extend({ preferredId: z.string().uuid() });
const config = z.object({
  owner: z.string().min(1),
  peptideGroups: z
    .array(
      z.object({
        name: label,
        names: z.array(label),
        formulations: z.array(z.string().trim().max(300)),
        preferredId: z.string().uuid().optional(),
      }),
    )
    .optional(),
  groups: z.array(libraryGroup),
  libraryGroups: z.array(libraryGroup).optional(),
  insightFoodGroups: z.array(foodGroup).optional(),
});
type FoodNameGroup = z.infer<typeof foodGroup>;
export type FoodAlias = z.infer<typeof config>["groups"][number];
const files = new Map<string, z.infer<typeof config> | null>();
function ownerAliases(user: string, directory = process.env.DIGEST_DATA_DIR) {
  if (!directory) return;
  if (!files.has(directory)) {
    try {
      files.set(
        directory,
        config.parse(JSON.parse(readFileSync(join(directory, "food-aliases.json"), "utf8"))),
      );
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      files.set(directory, null);
    }
  }
  const file = files.get(directory);
  if (file?.owner === user) return file;
}

export function foodAliases(user: string, directory?: string): FoodAlias[] {
  return ownerAliases(user, directory)?.groups ?? [];
}

export function libraryFoodAliases(user: string, directory?: string): FoodAlias[] {
  const file = ownerAliases(user, directory);
  return [...(file?.libraryGroups ?? []), ...(file?.groups ?? [])];
}

export function insightFoodAliases(user: string, directory?: string): FoodNameGroup[] {
  return ownerAliases(user, directory)?.insightFoodGroups ?? [];
}

const key = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");
const peptideKey = (name: string) => key(name.replace(/\s*[+/]\s*/g, " + "));
const foodKey = (name: string) => key(name.normalize("NFKC").replace(/[’‘]/g, "'").replace(/[–—−]/g, "-"));
export function peptideAliasResolver(user: string, directory?: string) {
  const groups = ownerAliases(user, directory)?.peptideGroups ?? [];
  return (name: string, formulation?: string) =>
    groups.find(
      (group) =>
        [group.name, ...group.names].some((alias) => peptideKey(alias) === peptideKey(name)) &&
        group.formulations.some((accepted) => key(accepted) === key(formulation ?? "")),
    );
}

export function peptideNameResolver(user: string, directory?: string) {
  const resolve = peptideAliasResolver(user, directory);
  return (name: string, formulation?: string) => resolve(name, formulation)?.name ?? name;
}

export const foodAlias = <T extends FoodNameGroup>(groups: T[], name: string, product?: string | null) =>
  groups.find(
    (g) =>
      [g.name, ...g.names].some((n) => foodKey(n) === foodKey(name)) &&
      g.products.some((p) => foodKey(p) === foodKey(product ?? "")),
  );

// Operate on a newly parsed snapshot. Preserve all original IDs, proportions,
// label facts, ingredient names, photos and nutrition.
export function applyFoodNames(meal: MealBreakdown, groups: FoodNameGroup[], title?: string) {
  if (!groups.length) return title;
  for (const c of meal.components) {
    const group = foodAlias(groups, c.name, c.product);
    if (!group) continue;
    if (title && key(title) === key(c.name)) title = group.name;
    for (const i of c.ingredients ?? []) {
      if (i.part_of && key(i.part_of) === key(c.name)) i.part_of = group.name;
    }
    c.name = group.name;
  }
  return title;
}
