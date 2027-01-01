// One immutable ingredient list per delivered meal across sync clients.
// A temp file + atomic hard link prevents partial reads and last-writer wins.
import { createHash, randomUUID } from "node:crypto";
import { linkSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { DatabaseSync } from "node:sqlite";
import { z } from "zod/v3";

const item = z
  .object({
    name: z.string().trim().min(1).max(240),
    amount: z.number().positive().max(100000).nullable(),
    unit: z.string().max(60),
    servingGrams: z.number().positive().max(100000).nullish(),
    libraryId: z.number().positive().int().optional(),
    estimated: z.boolean().optional(),
    partial: z.boolean().optional(),
    unmatched: z.boolean().optional(),
  })
  .strict()
  .refine((p) =>
    p.unmatched
      ? !p.libraryId
      : Boolean(p.libraryId && p.amount && ["g", "ml", "oz", "fl oz"].includes(p.unit)),
  );
const plan = z
  .object({
    stamp: z.number().int().positive().safe(),
    parts: z.array(item).min(1).max(720),
  })
  .strict();
export const planRequest = z
  .object({
    mealPlan: z.string().uuid(),
    proposal: plan.optional(),
  })
  .strict();

export function sharedMealPlan(
  db: DatabaseSync,
  owner: string,
  floor: string,
  root: string,
  request: z.infer<typeof planRequest>,
) {
  const entry = db
    .prepare(
      `SELECT created_at FROM entries WHERE id=? AND user_id=? AND kind='meal'
    AND created_at>=? AND coalesce(json_extract(details,'$.source'),'')<>'foodmarble'
    AND coalesce(json_extract(details,'$.meal.consumption'),'confirmed') IN ('confirmed','partial')`,
    )
    .get(request.mealPlan, owner, z.string().datetime().parse(floor));
  if (!entry) throw new Error("Meal outside feed");
  const key = createHash("sha256")
    .update(JSON.stringify([owner, request.mealPlan]))
    .digest("hex");
  const folder = join(root, "foodmarble-plans");
  const path = join(folder, key + ".json");
  if (request.proposal) {
    const delta = request.proposal.stamp - Date.parse(String(entry.created_at));
    if (!(delta >= 0 && delta % 1000 === 0 && delta < 86400000)) throw new Error("Invalid reservation");
    mkdirSync(folder, { recursive: true, mode: 0o700 });
    const temp = join(folder, randomUUID() + ".tmp");
    writeFileSync(temp, JSON.stringify(request.proposal), { mode: 0o600, flag: "wx" });
    try {
      linkSync(temp, path);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    } finally {
      unlinkSync(temp);
    }
  }
  try {
    return { plan: plan.parse(JSON.parse(readFileSync(path, "utf8"))) };
  } catch (error) {
    if (!request.proposal && (error as NodeJS.ErrnoException).code === "ENOENT") return { plan: null };
    throw error;
  }
}
