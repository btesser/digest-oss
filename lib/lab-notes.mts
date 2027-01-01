// Private, optional report annotations. A new import must match the original
// observation exactly before it can inherit anything from a reviewed report.
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod/v3";
import type { LabRow } from "./lab-archive.mts";

const text = z.string().max(300);
export const reportNote = z
  .object({
    document: text.min(1),
    reportedName: text.optional(),
    reportUnit: text.optional(),
    detail: text.optional(),
    reference: text.optional(),
    performance: text.optional(),
    method: text.optional(),
    specimen: text.optional(),
    panel: text.optional(),
    population: text.optional(),
    clinical: text.optional(),
    context: text.optional(),
  })
  .strict();
export type ReportNote = z.infer<typeof reportNote>;
export const labNotes = z
  .object({
    owner: z.string().min(1),
    notes: z.record(z.string().regex(/^[a-f0-9]{64}$/), reportNote),
  })
  .strict();

export function observationKey(r: LabRow) {
  return createHash("sha256")
    .update(
      JSON.stringify([
        r.source,
        r.provider,
        r.date,
        r.timestamp,
        r.code,
        r.marker,
        r.value,
        r.unit,
        r.reference,
        r.flag,
        r.method,
        r.specimen,
        r.panel,
        r.population,
      ]),
    )
    .digest("hex");
}

export async function annotateLabs(directory: string, user: string, rows: LabRow[]): Promise<LabRow[]> {
  if (!rows.length) return rows;
  try {
    const data = labNotes.parse(JSON.parse(await readFile(join(directory, "lab-notes.json"), "utf8")));
    if (data.owner !== user) return rows;
    return rows.map((r) => {
      const report = data.notes[observationKey(r)];
      return report && !r.report ? { ...r, report } : r;
    });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return rows;
    throw error;
  }
}
