import type { LabRow } from "./lab-archive.mts";

export const noTarget = "No personal target inferred";

// Only use ranges supplied with this observation. Missing ranges remain missing.
export function guidance(row: LabRow) {
  const original = row.reference.trim() || row.report?.reference?.trim() || "";
  return {
    original,
    reason: original ? "" : "No interval supplied",
    clinical: row.report?.clinical?.trim() || "",
    performance: row.report?.performance?.trim() || "",
  };
}
