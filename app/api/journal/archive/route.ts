import { getDb } from "@/db";
import { entries } from "@/db/schema";
import { entryTimeOrder, fail, json, owner, parseEntry } from "@/lib/server";
import { eq } from "drizzle-orm";
import { journalWindow } from "@/lib/journal-window";
import { shiftCalendarDay } from "@/lib/journal-trends";
import { z } from "zod/v3";

export const dynamic = "force-dynamic";
const pageSize = 200;
const offsetInput = z
  .string()
  .regex(/^\d{1,7}$/)
  .transform(Number)
  .refine(Number.isSafeInteger);

// Keep the initial journal small; older records remain available in bounded,
// owner-scoped pages using the same stable order as the timeline and export.
export async function GET(request: Request) {
  try {
    const userId = await owner();
    const query = new URL(request.url).searchParams;
    if (query.has("weekEnding")) {
      const end = z
        .string()
        .date()
        .refine((d) => d >= "2020-01-07" && d < "9999-12-31")
        .parse(query.get("weekEnding"));
      return json(await journalWindow(userId, shiftCalendarDay(end, -6), end));
    }
    const offset = offsetInput.parse(query.get("offset") ?? "0");
    const rows = await getDb()
      .select()
      .from(entries)
      .where(eq(entries.userId, userId))
      .orderBy(...entryTimeOrder)
      .limit(pageSize + 1)
      .offset(offset);
    const hasMore = rows.length > pageSize;
    return json({
      entries: rows.slice(0, pageSize).map(parseEntry),
      hasMore,
      nextOffset: hasMore ? offset + pageSize : null,
    });
  } catch (e) {
    return fail(e);
  }
}
