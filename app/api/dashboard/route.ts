import {
  applyFoodNames,
  foodAliases,
  insightFoodAliases,
  peptideNameResolver,
} from "@/lib/food-aliases.mts";
import { z } from "zod/v3";
import { withArchive, workoutArchive } from "@/lib/workout-archive";
import { dataDirectory, sqlite } from "@/db/sqlite.mts";
import { connectedWindow } from "@/lib/connected-window";
import { dashboardDays } from "@/lib/dashboard";
import { dateKey } from "@/lib/journal";
import { shiftCalendarDay } from "@/lib/journal-trends";
import { journalWindow } from "@/lib/journal-window";
import { fail, json, owner } from "@/lib/server";

export async function GET(request: Request) {
  try {
    const user = await owner();
    const archive = await workoutArchive(dataDirectory(), user);
    if (new URL(request.url).searchParams.get("activity") === "latest") {
      const live = sqlite()
        .prepare(
          "SELECT max(date) AS day FROM measurements WHERE user_id=? AND ((source='totem_whoop' AND metric='workout_minutes') OR (source='apple_health' AND metric IN ('exercise_time','apple_exercise_time'))) AND unit='min' AND length(date)=10 AND date<=?",
        )
        .get(user, dateKey());
      return json({
        day:
          [
            ...archive.filter((m) => m.metric === "workout_minutes").map((m) => m.date),
            String(live?.day ?? ""),
          ]
            .sort()
            .at(-1) || null,
      });
    }
    const end = z
      .string()
      .date()
      .refine((d) => d >= "2020-04-01" && d <= dateKey())
      .parse(new URL(request.url).searchParams.get("end"));
    const start = shiftCalendarDay(end, -89);
    const { entries, throneSessions } = await journalWindow(user, start, end);
    const data = connectedWindow(sqlite(), user, start, end, true);
    const insightAliases = insightFoodAliases(user);
    for (const { details } of entries) {
      if (details.meal) applyFoodNames(details.meal, insightAliases);
    }
    const aliases = [...foodAliases(user), ...insightAliases];
    const foodNames = aliases.length
      ? Object.fromEntries(
          aliases.flatMap((g) => [g.name, ...g.names].map((n) => [n.toLowerCase(), g.name])),
        )
      : undefined;
    return json(
      dashboardDays(entries, throneSessions, end, {
        ...data,
        metrics: withArchive(data.metrics, archive, start, end),
        points: data.readings,
        foodNames,
        peptideName: peptideNameResolver(user),
      }),
    );
  } catch (error) {
    return fail(error);
  }
}
