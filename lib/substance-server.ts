import { getDb } from "@/db";
import { substances } from "@/db/schema";
import { and, eq, desc } from "drizzle-orm";
import { substanceInput, type Substance } from "@/lib/substances";
import { HttpError } from "@/lib/server";
import { z } from "zod/v3";
import { normalizeDose, doseSummary } from "@/lib/dose";
import { inferNutrientProfile } from "@/lib/daily-nutrition";
export async function listSubstances(userId: string) {
  const db = getDb();
  const seed = process.env.DIGEST_STARTER_SUBSTANCES;
  if (seed) {
    const parsed = z
      .object({ ownerUserId: z.string(), items: z.array(substanceInput).max(100) })
      .safeParse(JSON.parse(seed));
    if (parsed.success && parsed.data.ownerUserId === userId) {
      for (const s of parsed.data.items) {
        const now = new Date().toISOString();
        await db
          .insert(substances)
          .values({ id: s.id, userId, value: JSON.stringify(s), createdAt: now, updatedAt: now })
          .onConflictDoNothing();
      }
    }
  }
  const rows = await db
    .select()
    .from(substances)
    .where(eq(substances.userId, userId))
    .orderBy(desc(substances.updatedAt));
  return rows.map(
    (row) =>
      ({ ...JSON.parse(row.value), createdAt: row.createdAt, updatedAt: row.updatedAt }) as Substance,
  );
}
export async function saveSubstance(userId: string, payload: unknown) {
  const id = z.object({ id: z.string().uuid() }).parse(payload).id,
    db = getDb(),
    prior = await db.select().from(substances).where(eq(substances.id, id)).get();
  if (prior && prior.userId !== userId) throw new HttpError(404, "Item not found.");
  const s = substanceInput.parse({ ...(prior ? JSON.parse(prior.value) : {}), ...(payload as object) });
  if (s.dosePreset) {
    s.dosePreset = normalizeDose(s.dosePreset);
    s.usualDose = doseSummary(s.dosePreset);
  }
  if (s.nutrientProfile?.derivedFromDose) s.nutrientProfile = inferNutrientProfile(s.name, s.dosePreset);
  if (
    s.nutrientProfile &&
    s.dosePreset &&
    s.nutrientProfile.unitName.trim().toLowerCase() !== s.dosePreset.unitName.trim().toLowerCase()
  )
    throw new HttpError(400, "Product nutrients and dose preset must use the same unit.");
  const now = new Date().toISOString(),
    row = {
      id: s.id,
      userId,
      value: JSON.stringify(s),
      createdAt: prior?.createdAt ?? now,
      updatedAt: now,
    };
  if (prior)
    await db
      .update(substances)
      .set(row)
      .where(and(eq(substances.id, s.id), eq(substances.userId, userId)));
  else await db.insert(substances).values(row);
  return { ...s, createdAt: row.createdAt, updatedAt: now };
}
