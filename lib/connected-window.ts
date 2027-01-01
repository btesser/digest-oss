import { environmentDays } from "@/lib/environment.mts";
import { citySource } from "@/lib/pollen-history.mts";
import { forecasts, forecastTrends } from "@/lib/allergens.mts";
import { airDays } from "@/lib/air.mts";
import type { DatabaseSync } from "node:sqlite";
import type { Measure } from "./connected-trends.mts";
import { measurementBounds, measurementRangeSql } from "./measurement-window.mts";
import { glucoseWindow } from "./lingo-store.mts";

export function connectedWindow(
  db: DatabaseSync,
  user: string,
  start: string,
  end: string,
  includePoints = false,
) {
  const glucose = glucoseWindow(db, user, start, end, includePoints);

  const metrics = db
    .prepare(
      "SELECT source,date,metric,value,unit FROM measurements WHERE user_id=? AND (source IN ('foodmarble','totem_whoop','renpho',?) OR source GLOB 'custom_*' OR source='apple_health' AND metric IN ('apple_exercise_time','exercise_time','step_count','resting_heart_rate','time_in_daylight','environmental_audio_exposure')) AND " +
        measurementRangeSql,
    )
    .all(user, citySource, ...measurementBounds(start, end)) as Measure[];
  // Keep frequent environmental readings out of the browser payload.
  const air = airDays(db, user, start, end) as Measure[];
  const outdoors = forecastTrends(forecasts(db, user, start, end));
  return {
    ...glucose,
    environment: environmentDays(db, user, start, end),
    metrics: [...metrics, ...air, ...outdoors],
  };
}
