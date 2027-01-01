import { environmentSource, environmentStatus, checkSource } from "@/lib/environment.mts";
import { citySource, cityCoverage } from "@/lib/pollen-history.mts";
import { forecastSource, latestForecast } from "@/lib/allergens.mts";
import { lingoStatus } from "@/lib/lingo-store.mts";
import { sqlite } from "@/db/sqlite.mts";
import { photoReviewProvider } from "@/lib/codex-photo-review";
import { throneInsights, throneSyncStatus } from "@/lib/throne-store.mts";
import { getDb } from "@/db";
import { aiBudgets, entries, measurements, preferences, reports } from "@/db/schema";
import { defaultPreferences, preferencesInput } from "@/lib/journal";
import {
  aiConfigured,
  fail,
  guardOrigin,
  json,
  owner,
  parseEntry,
  saveEntry,
  entryTimeOrder,
} from "@/lib/server";
import { and, desc, eq, ne } from "drizzle-orm";
import { z } from "zod/v3";
import { listSubstances } from "@/lib/substance-server";
export const dynamic = "force-dynamic";
export async function GET() {
  try {
    const userId = await owner();
    const db = getDb();
    const month = new Intl.DateTimeFormat("en-CA", {
      timeZone: process.env.NEXT_PUBLIC_DIGEST_TIMEZONE || "UTC",
      year: "numeric",
      month: "2-digit",
    }).format(new Date());
    const [rows, prefs, reportRows, metrics, budget, catalog] = await Promise.all([
      db
        .select()
        .from(entries)
        .where(eq(entries.userId, userId))
        .orderBy(...entryTimeOrder)
        .limit(501),
      db.select().from(preferences).where(eq(preferences.userId, userId)).get(),
      db
        .select()
        .from(reports)
        .where(eq(reports.userId, userId))
        .orderBy(desc(reports.createdAt))
        .limit(30),
      db
        .select()
        .from(measurements)
        .where(
          and(
            eq(measurements.userId, userId),
            ne(measurements.source, environmentSource),
            ne(measurements.source, checkSource),
            ne(measurements.source, citySource),
            ne(measurements.source, forecastSource),
            ne(measurements.source, "govee"),
            ne(measurements.source, "levoit"),
            ne(measurements.source, "lingo"),
            ne(measurements.metric, "lingo_sensor_glucose"),
            ne(measurements.metric, "blood_glucose"),
          ),
        )
        .orderBy(desc(measurements.date))
        .limit(1000),
      db
        .select()
        .from(aiBudgets)
        .where(eq(aiBudgets.id, `${userId}|${month}`))
        .get(),
      listSubstances(userId),
    ]);
    return json({
      entriesLimited: rows.length > 500,
      archiveOffset: rows.length > 500 ? 500 : null,
      substances: catalog,
      entries: rows.slice(0, 500).map(parseEntry),
      preferences: prefs ? preferencesInput.parse(JSON.parse(prefs.value)) : defaultPreferences,
      reports: reportRows.map((r) => ({
        ...r,
        observations: JSON.parse(r.observations),
        sources: JSON.parse(r.sources),
      })),
      measurements: metrics,
      measurementCount: Number(
        sqlite().prepare("SELECT COUNT(*) AS count FROM measurements WHERE user_id=?").get(userId)?.count ??
          0,
      ),
      lingo: lingoStatus(sqlite(), userId),
      throneSessions: throneInsights(
        userId,
        new Date(Date.now() - 90 * 86400000).toISOString(),
        new Date().toISOString(),
      ),
      environment: environmentStatus(sqlite(), userId),
      outdoor: latestForecast(sqlite(), userId),
      cityPollen: cityCoverage(sqlite(), userId),
      throneSync: throneSyncStatus(userId),
      connections: {
        enabled: process.env.DIGEST_CONNECTIONS?.split(",").filter(Boolean) ?? [],
        dailyReportScheduled: process.env.DIGEST_DAILY_REPORT_SCHEDULED === "1",
        photoReviewProvider: photoReviewProvider(),
        liveAI: aiConfigured() ? "configured" : "setup_required",
        totem: "not_verified",
        health: "not_verified",
        push: "not_configured",
      },
      aiAllowance: { reservedCents: budget?.reservedCents ?? 0, maxCents: 2000 },
    });
  } catch (e) {
    return fail(e);
  }
}
export async function POST(request: Request) {
  try {
    guardOrigin(request);
    const payload = await request.json();
    const options = z.object({ rememberDoseDefaults: z.boolean().optional() }).parse(payload);
    return json({ entry: await saveEntry(await owner(), payload, options) }, 201);
  } catch (e) {
    return fail(e);
  }
}
