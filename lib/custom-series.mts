// Register local daily summaries here. The importer and chart picker use the same definitions.
// Public metadata only. Never include access credentials, file paths or observations.
export const customSeries = [
  ["custom_bottle", "custom_bottle_water", "Water from bottle", "mL"],
] as const satisfies readonly (readonly [`custom_${string}`, `custom_${string}`, string, string])[];

const keys = new Set<string>();
for (const [source, metric, label, unit] of customSeries) {
  if (
    !/^custom_[a-z][a-z0-9_]{0,32}$/.test(source) ||
    !metric.startsWith(source + "_") ||
    !/^[a-z0-9_]{1,100}$/.test(metric) ||
    keys.has(metric) ||
    !label.trim() ||
    !unit.trim() ||
    unit.length > 40
  ) throw new Error("Invalid or duplicate custom series definition");
  keys.add(metric);
}
