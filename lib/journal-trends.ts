import { type JournalEntry } from "@/lib/journal";
import type { ThroneObservation } from "@/lib/throne-store.mts";

const dayFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: process.env.NEXT_PUBLIC_DIGEST_TIMEZONE || "UTC",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
export function shiftCalendarDay(day: string, offset: number) {
  const date = new Date(`${day}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}
export type TrendDay = {
  day: string;
  meals: number;
  stools: number;
  symptoms: number;
  medications: number;
  total: number;
  pendingMeals: number;
  peakSeverity: number | null;
};

function isBristolType(value: number | null | undefined): value is number {
  return value != null && Number.isInteger(value) && value >= 1 && value <= 7;
}

/** Descriptive counts only. No entry means unknown, never a symptom-free day. */
export function journalTrends(
  entries: JournalEntry[],
  endDay: string,
  windowDays: 7 | 30 | 90,
  throneSessions: ThroneObservation[] = [],
) {
  const days: TrendDay[] = Array.from({ length: windowDays }, (_, i) => ({
    day: shiftCalendarDay(endDay, i - windowDays + 1),
    meals: 0,
    stools: 0,
    symptoms: 0,
    medications: 0,
    total: 0,
    pendingMeals: 0,
    peakSeverity: null,
  }));
  const byDay = new Map(days.map((day) => [day.day, day]));
  const bristol = Array.from({ length: 7 }, (_, i) => ({ type: i + 1, count: 0 }));
  const severity: number[] = [];
  let plannedMeals = 0,
    unknownMeals = 0,
    mealsMissingBreakdown = 0,
    plannedDoses = 0,
    savedEntries = 0,
    confirmedMeals = 0,
    stools = 0,
    symptoms = 0;
  function countStool(day: TrendDay, value: number | null | undefined) {
    stools++;
    day.stools++;
    if (isBristolType(value)) bristol[value - 1].count++;
  }

  const throneStools = new Map<string, { day: TrendDay | undefined; bristol: number | null | undefined }>();
  const linkedStools = new Map<string, { bristol: number | null | undefined }>();
  for (const session of throneSessions) {
    if (!session.hasStool || throneStools.has(session.id)) continue;
    const instant = new Date(session.completedAt);
    if (!Number.isFinite(instant.getTime())) continue;
    const stool = {
      day: byDay.get(dayFormatter.format(instant)),
      bristol: session.scores.bristolStoolScale,
    };
    throneStools.set(session.id, stool);
    for (const id of session.linkedEntryIds) linkedStools.set(id, stool);
  }

  const seen = new Set<string>();
  for (const entry of entries) {
    if (seen.has(entry.id)) continue;
    seen.add(entry.id);
    const linkedStool = entry.kind === "stool" ? linkedStools.get(entry.id) : undefined;
    if (linkedStool) {
      if (!isBristolType(linkedStool.bristol)) linkedStool.bristol = entry.details.bristol;
      continue;
    }
    const instant = new Date(entry.occurredAt);
    if (!Number.isFinite(instant.getTime())) continue;
    const day = byDay.get(dayFormatter.format(instant));
    if (!day) continue;
    savedEntries++;
    if (entry.kind === "meal") {
      const meal = entry.details.meal;
      if (meal?.consumption === "planned") {
        plannedMeals++;
        day.pendingMeals++;
        continue;
      }
      if (!meal || meal.consumption === "unknown") {
        unknownMeals++;
        day.pendingMeals++;
        continue;
      }
      confirmedMeals++;
      day.meals++;
      if (!meal.components.length) mealsMissingBreakdown++;
    } else if (entry.kind === "stool") {
      countStool(day, entry.details.bristol);
    } else if (entry.kind === "symptom") {
      symptoms++;
      day.symptoms++;
      const imported = entry.details.foodMarbleRatings;
      const ratings = imported?.length ? imported.map((r) => r.score) : [entry.details.severity];
      for (const rating of ratings) {
        if (rating != null && rating >= 0 && rating <= 10)
          day.peakSeverity = Math.max(day.peakSeverity ?? 0, rating);
      }
      if (imported?.length) {
        const reported = imported.filter((r) => r.score > 0);
        if (reported.length) severity.push(...reported.map((r) => r.score));
        else severity.push(0);
      }
      const value = imported?.length ? undefined : entry.details.severity;
      if (value != null && Number.isFinite(value) && value >= 0 && value <= 10) severity.push(value);
    } else {
      if (entry.details.change === "planned") {
        plannedDoses++;
        continue;
      }
      day.medications++;
    }
    day.total++;
  }
  for (const stool of throneStools.values()) {
    if (!stool.day) continue;
    countStool(stool.day, stool.bristol);
    stool.day.total++;
    savedEntries++;
  }
  return {
    days,
    startDay: days[0].day,
    endDay,
    windowDays,
    savedEntries,
    observedEntries: days.reduce((sum, day) => sum + day.total, 0),
    loggedDays: days.filter((day) => day.total > 0).length,
    confirmedMeals,
    stools,
    symptoms,
    bristol,
    bristolCount: bristol.reduce((sum, value) => sum + value.count, 0),
    severityCount: severity.length,
    averageSeverity: severity.length
      ? severity.reduce((sum, value) => sum + value, 0) / severity.length
      : null,
    severityRange: severity.length ? ([Math.min(...severity), Math.max(...severity)] as const) : null,
    plannedMeals,
    unknownMeals,
    mealsMissingBreakdown,
    plannedDoses,
  };
}
