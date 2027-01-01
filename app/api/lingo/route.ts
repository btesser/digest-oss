import { connectedWindow } from "@/lib/connected-window";
import { sqlite } from "@/db/sqlite.mts";
import { fail, guardOrigin, HttpError, json, owner } from "@/lib/server";
import { glucoseWindow, lingoBatch, saveLingo } from "@/lib/lingo-store.mts";
import { z } from "zod/v3";

export async function POST(request: Request) {
  try {
    const user = await owner();
    guardOrigin(request);
    if (
      !request.headers.get("content-type")?.startsWith("application/json") ||
      Number(request.headers.get("content-length") ?? Infinity) > 300000
    )
      throw new HttpError(400, "Expected a bounded glucose batch.");
    const rows = lingoBatch.parse(await request.json().catch(() => null));
    return json(saveLingo(sqlite(), user, rows));
  } catch (error) {
    return fail(error);
  }
}

export async function GET(request: Request) {
  try {
    const user = await owner();
    const query = new URL(request.url).searchParams;
    const start = z.string().date().parse(query.get("start")),
      end = z.string().date().parse(query.get("end"));
    if (end < start || Date.parse(end) - Date.parse(start) > 89 * 86400000)
      throw new HttpError(400, "Select up to 90 days.");
    const db = sqlite();
    if (start === end) return json(glucoseWindow(db, user, start, end));
    return json(connectedWindow(db, user, start, end));
  } catch (error) {
    return fail(error);
  }
}
