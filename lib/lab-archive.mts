import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod/v3";
import type { DatabaseSync } from "node:sqlite";
import { reportNote } from "./lab-notes.mts";
import { journalDate } from "./journal-date.mts";

const short = z.string().max(180);
export const archiveRows = z
  .array(
    z
      .object({
        source: z.enum(["healthex", "function_health"]),
        date: z.string().date(),
        marker: short.min(1),
        value: short.min(1),
        unit: short,
        reference: short.default(""),
        flag: short.default(""),
        provider: short.default(""),
        panel: short.optional(),
        specimen: short.optional(),
        method: short.optional(),
        population: short.optional(),
        report: reportNote.optional(),
      })
      .strict(),
  )
  .max(30000);
const archive = z.object({ owner: z.string().min(1), rows: archiveRows });
export type LabRow = Omit<z.infer<typeof archiveRows>[number], "source"> & {
  source: string;
  timestamp?: string;
  code?: string;
};
const names: Record<string, string> = {
  cort: "Cortisol",
  ua: "Uric acid",
  fruct: "Fructosamine",
  ggt: "GGT",
  alp: "Alkaline phosphatase",
  apob: "ApoB",
  ezcr: "Creatinine",
  tsh: "TSH",
  tgl: "Triglycerides",
  shbg: "SHBG",
  hdl: "HDL cholesterol",
  chol: "Total cholesterol",
  crp: "hs-CRP",
  alb: "Albumin",
  vitd: "Vitamin D",
  testo: "Total testosterone",
  ferr: "Ferritin",
  estrad: "Estrogen",
  "free-t": "Free testosterone",
  ldlcal: "LDL cholesterol",
  egfr: "eGFR",
  "ldlcal-apob": "LDL/ApoB ratio",
  "chol-hdl": "Total cholesterol/HDL ratio",
  "tgl-hdl": "Triglycerides/HDL ratio",
  "remnant-chol": "Remnant cholesterol",
  rythm_score: "Rythm score",
  biological_age: "Biological age",
};
export function rythmRows(db: DatabaseSync, user: string): LabRow[] {
  return db
    .prepare(
      "SELECT date, metric, value, unit FROM measurements WHERE user_id=? AND source='rythm_health' ORDER BY date DESC",
    )
    .all(user)
    .map(rythmRow);
}
export function rythmRow(row: Record<string, unknown>): LabRow {
  return {
    timestamp: String(row.date),
    code: String(row.metric),
    date:
      String(row.date).length === 10
        ? String(row.date)
        : journalDate(Date.parse(String(row.date))).slice(0, 10),
    marker: names[String(row.metric)] ?? String(row.metric),
    value: String(row.value),
    unit: String(row.unit),
    reference: "",
    flag: "",
    source: "rythm_health",
    provider: "Rythm Health",
  };
}
export async function labArchive(directory: string, user: string) {
  try {
    const data = archive.parse(JSON.parse(await readFile(join(directory, "lab-archive.json"), "utf8")));
    if (data.owner !== user) return [];
    const seen = new Set<string>();
    return data.rows.filter((row) => {
      // The schema gives each field a stable position. Preserve separate draws
      // or observations that differ in any report field.
      const key = JSON.stringify(row);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
}
