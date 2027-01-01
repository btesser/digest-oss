import { z } from "zod/v3";
import { sqlite } from "@/db/sqlite.mts";
import { cityDays } from "@/lib/pollen-history.mts";
import { forecasts, peaks } from "@/lib/allergens.mts";
import { fail, json, owner } from "@/lib/server";

export async function GET(request: Request) {
  try {
    const user = await owner();
    const day = z.string().date().parse(new URL(request.url).searchParams.get("day"));
    const [record] = forecasts(sqlite(), user, day, day);
    return json({
      city: cityDays(sqlite(), user, day, day)[0] ?? null,
      forecast: record ? { ...record, peaks: peaks(record.scores) } : null,
    });
  } catch (error) {
    return fail(error);
  }
}
