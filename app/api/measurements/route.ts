import { annotateLabs } from "@/lib/lab-notes.mts";
import { rythmRow } from "@/lib/lab-archive.mts";
import { z } from "zod/v3";
import { dataDirectory, sqlite } from "@/db/sqlite.mts";
import { measurementBounds, measurementRangeSql } from "@/lib/measurement-window.mts";
import { HttpError, fail, json, owner } from "@/lib/server";

export const dynamic = "force-dynamic";
const pageSize = 40;

export async function GET(request: Request) {
  try {
    const user = await owner();
    const query = new URL(request.url).searchParams;
    const start = z.string().date().parse(query.get("start"));
    const end = z.string().date().parse(query.get("end"));
    if (start < "2020-01-01" || end < start || Date.parse(end) - Date.parse(start) > 89 * 86400000) {
      throw new HttpError(400, "Select up to 90 days.");
    }
    const source = z
      .string()
      .regex(/^[a-z0-9_]{1,40}$/)
      .nullable()
      .parse(query.get("source"));
    const offset = z.coerce
      .number()
      .int()
      .min(0)
      .max(1000000)
      .parse(query.get("offset") ?? 0);
    const args = [user, ...measurementBounds(start, end)];
    const db = sqlite();
    const range = " FROM measurements WHERE user_id=? AND " + measurementRangeSql;
    const sources = db
      .prepare("SELECT DISTINCT source" + range + " ORDER BY source")
      .all(...args)
      .map((row) => String(row.source));
    const filtered = range + (source ? " AND source=?" : "");
    if (source) args.push(source);
    const total = Number(db.prepare("SELECT COUNT(*) AS count" + filtered).get(...args)?.count ?? 0);
    const rows = db
      .prepare(
        "SELECT id, date, source, metric, value, unit" +
          filtered +
          " ORDER BY julianday(date) DESC, id DESC LIMIT ? OFFSET ?",
      )
      .all(...args, pageSize, offset);
    const labs = await annotateLabs(
      dataDirectory(),
      user,
      rows.filter((r) => r.source === "rythm_health").map(rythmRow),
    );
    let index = 0;
    const annotated = rows.map((row) =>
      row.source === "rythm_health" ? { ...row, lab: labs[index++] } : row,
    );
    return json({
      rows: annotated,
      sources,
      total,
      nextOffset: offset + rows.length < total ? offset + rows.length : null,
    });
  } catch (error) {
    return fail(error);
  }
}
