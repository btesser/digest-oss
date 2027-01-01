import { getDb } from "@/db";
import { entries, measurements, photos, preferences, reports } from "@/db/schema";
import { eq } from "drizzle-orm";
import { fail, owner, parseEntry, entryTimeOrder } from "@/lib/server";
import { listFoods } from "@/lib/food-server";
import { listSubstances } from "@/lib/substance-server";
export const dynamic = "force-dynamic";
export async function GET() {
  try {
    const userId = await owner(),
      db = getDb();
    const [e, p, r, m, ph, catalog, foodCatalog] = await Promise.all([
      db
        .select()
        .from(entries)
        .where(eq(entries.userId, userId))
        .orderBy(...entryTimeOrder),
      db.select().from(preferences).where(eq(preferences.userId, userId)).get(),
      db.select().from(reports).where(eq(reports.userId, userId)),
      db.select().from(measurements).where(eq(measurements.userId, userId)),
      db.select().from(photos).where(eq(photos.userId, userId)),
      listSubstances(userId),
      listFoods(userId),
    ]);
    return new Response(
      JSON.stringify(
        {
          exportedAt: new Date().toISOString(),
          foods: foodCatalog,
          substances: catalog,
          timezone: process.env.NEXT_PUBLIC_DIGEST_TIMEZONE || "UTC",
          entries: e.map(parseEntry),
          preferences: p ? JSON.parse(p.value) : null,
          reports: r.map((v) => ({
            ...v,
            observations: JSON.parse(v.observations),
            sources: JSON.parse(v.sources),
          })),
          measurements: m,
          photos: ph.map((v) => ({
            id: v.id,
            url: `/api/photos/${v.id}`,
            createdAt: v.createdAt,
            contentType: v.contentType,
          })),
          photoNote: "Original photos can be downloaded individually through their signed-in URLs.",
        },
        null,
        2,
      ),
      {
        headers: {
          "Content-Type": "application/json",
          "Content-Disposition": 'attachment; filename="digest-export.json"',
          "Cache-Control": "private, no-store",
        },
      },
    );
  } catch (e) {
    return fail(e);
  }
}
