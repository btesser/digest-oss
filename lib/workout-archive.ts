import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod/v3";
import { dateKey } from "./journal";
import type { Measure } from "./connected-trends.mts";

const schema = z.object({
  owner: z.string().min(1),
  rows: z.array(
    z.object({
      source: z.literal("totem_whoop"),
      metric: z.string(),
      value: z.string(),
      unit: z.string(),
      date: z.string().refine((d) => Number.isFinite(Date.parse(d))),
    }),
  ),
});
export async function workoutArchive(directory: string, user: string) {
  try {
    const data = schema.parse(JSON.parse(await readFile(join(directory, "whoop-archive.json"), "utf8")));
    return data.owner === user ? data.rows : [];
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
}
const day = (m: Measure) => (m.date.length === 10 ? m.date : dateKey(m.date));
export function withArchive(live: Measure[], archive: Measure[], start: string, end: string) {
  const existing = new Set(
    live.filter((m) => m.source === "totem_whoop").map((m) => day(m) + ":" + m.metric),
  );
  return live.concat(
    archive.filter((m) => {
      const d = day(m);
      if (d < start || d > end || existing.has(d + ":" + m.metric)) return false;
      if (m.metric === "strain" && existing.has(d + ":day_strain")) return false;
      if (
        ["sleep_start", "sleep_asleep"].includes(m.metric) &&
        ["sleep_start", "sleep_asleep", "sleep_duration"].some((k) => existing.has(d + ":" + k))
      )
        return false;
      return true;
    }),
  );
}
