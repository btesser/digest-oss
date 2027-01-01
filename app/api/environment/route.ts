import { z } from "zod/v3";
import { sqlite } from "@/db/sqlite.mts";
import { fail, guardOrigin, HttpError, json, owner } from "@/lib/server";
import { environmentDays, saveCheck } from "@/lib/environment.mts";
import { forecastLocation } from "@/lib/allergens.mts";

export async function GET(request: Request) {
  try {
    const user = await owner();
    const day = z
      .string()
      .date()
      .refine((d) => d >= "2020-01-01")
      .parse(new URL(request.url).searchParams.get("day"));
    return json({
      location: forecastLocation,
      record: environmentDays(sqlite(), user, day, day, true)[0] ?? null,
    });
  } catch (error) {
    return fail(error);
  }
}
export async function PUT(request: Request) {
  try {
    const user = await owner();
    guardOrigin(request);
    if (
      !request.headers.get("content-type")?.startsWith("application/json") ||
      Number(request.headers.get("content-length") ?? Infinity) > 2048
    )
      throw new HttpError(400, "Expected a small JSON check-in.");
    return json(saveCheck(sqlite(), user, await request.json().catch(() => null)));
  } catch (error) {
    return fail(error);
  }
}
