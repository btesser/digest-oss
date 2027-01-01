import { guidance } from "./lab-guidance.mts";
import type { LabRow } from "./lab-archive.mts";

// Only join known label variants. Keep specimen, fraction and assay distinctions.
const names = [
  ["Albumin"],
  ["Neutrophils", "NEUTS", "Auto Neutrophil %"],
  ["Lymphocytes", "LYMPHS", "Auto Lymphocyte %"],
  ["Monocytes", "MONOS", "Auto Monocyte %"],
  ["Basophils", "BASOS", "Auto Basophil %"],
  ["Eosinophils", "EOS", "Auto Eosinophil %"],
  [
    "Immature granulocytes",
    "% IMMATURE GRANS",
    "Auto Immature Granulocyte %",
    "Granulocytes, immature (%)",
  ],
  [
    "Absolute immature granulocytes",
    "ABS IMMATURE GRANS",
    "Auto Immature Granulocyte #",
    "Granulocytes, immature",
  ],
  ["Absolute neutrophils", "ABSOLUTE NEUTS", "Auto Neutrophil #"],
  ["Absolute lymphocytes", "ABSOLUTE LYMPHS", "Auto Lymphocyte #"],
  ["Absolute monocytes", "ABSOLUTE MONOS", "Auto Monocyte #"],
  ["Absolute basophils", "ABSOLUTE BASOS", "Auto Basophil #"],
  ["Absolute eosinophils", "ABSOLUTE EOS", "Auto Eosinophil #"],
  ["NRBC", "Auto NRBC"],
  ["Absolute NRBC", "Auto NRBC #"],
  ["Vitamin E (alpha tocopherol)", "VIT E, A-TOCOPHEROL"],
  ["Total cholesterol/HDL ratio", "CHOL/HDLC RATIO"],
  ["Estradiol"],
  ["Vitamin A"],
  ["Sodium"],
  ["Potassium"],
  ["Chloride"],
  ["Calcium"],
  ["Anion gap"],
  ["Direct bilirubin"],
  ["Creatinine · urine", "CREATININE (MG/DL), UR"],
  ["Albumin · urine", "ALBUMIN, URINE"],
  ...[
    "Appearance",
    "Bacteria",
    "Bilirubin",
    "Color",
    "Glucose",
    "Hyaline cast",
    "Ketones",
    "Leukocyte esterase",
    "Nitrite",
    "Occult blood",
    "pH",
    "Protein",
    "RBC",
    "Specific gravity",
    "Squamous cells",
    "Urobilinogen",
    "WBC",
  ].map((n) => [n + " · urine"]),
  ["Squamous cells · urine", "SQUAMOUS EPITHELIAL CELLS · urine"],
  ["Alkaline phosphatase"],
  ["ALT", "ALT (SGPT)", "SGPT (ALT)"],
  ["ApoB", "Apolipoprotein B"],
  ["AST", "AST (SGOT)", "SGOT (AST)"],
  ["BUN", "Urea nitrogen (BUN)"],
  ["Carbon dioxide", "CO2"],
  ["Cortisol", "Cortisol, total"],
  ["Creatinine"],
  ["eGFR"],
  ["Estimated average glucose", "Calc mean bld gluc"],
  ["Ferritin"],
  ["Free T4", "T4, free"],
  ["Free testosterone", "Testosterone, free"],
  ["GGT", "Gamma glutamyl transferase (GGT)"],
  ["Glucose"],
  ["HDL cholesterol", "HDL"],
  ["Hematocrit", "HCT"],
  ["Hemoglobin", "HGB"],
  ["Hemoglobin A1c", "HbA1c"],
  ["hs-CRP", "HS CRP", "CRP, high sensitivity"],
  ["LDL cholesterol", "LDL-cholesterol", "Calculated LDL"],
  ["MCH", "Mean cell hemoglobin"],
  ["MCHC", "Mean cell hemoglobin concentration"],
  ["MCV", "Mean cell volume"],
  ["MPV", "Mean platelet volume"],
  ["Platelet count", "PLT", "PLTS"],
  ["RDW", "Red cell distribution width"],
  ["Red blood cell count", "RBC count"],
  ["SHBG", "Sex hormone binding globulin"],
  ["Total bilirubin", "Bilirubin, total", "Bilirubin total"],
  ["Total cholesterol", "Cholesterol, total", "Cholesterol"],
  ["Total protein", "Protein, total", "Total protein serum"],
  ["Total testosterone", "Testosterone, total", "Testosterone, total, MS"],
  ["Triglycerides"],
  ["Uric acid"],
  ["Vitamin D, 25-OH total", "25 OH VIT D (TOTAL)", "Vitamin D 25 hydroxy", "Vitamin D,25-OH,Total,IA"],
  ["White blood cell count", "WBC count"],
];
const normalize = (text: string) => text.trim().replace(/\s+/g, " ").toLowerCase();
const aliases = new Map(
  names.flatMap((group) => group.map((label) => [normalize(label), group[0]] as const)),
);

// These are alternate spellings of the same scale. Never change a reported number.
const unitNames = new Map([
  ["/hpf", "/HPF"],
  ["/lpf", "/LPF"],
  ["g/dl", "g/dL"],
  ["mg/dl", "mg/dL"],
  ["ng/dl", "ng/dL"],
  ["fl", "fL"],
  ["ug/dL", "mcg/dL"],
  ["Thousand/uL", "K/uL"],
  ["x103/uL", "K/uL"],
  ["Million/uL", "M/uL"],
  ["mIU/L", "uIU/mL"],
  ["mIU/mL", "IU/L"],
]);
function unitName(unit: string) {
  const text = unit.trim().replace(/[µμ]/g, "u");
  return unitNames.get(text.replace(/\s/g, "")) ?? text;
}

// Some saved Function rows have a unit prefix attached to the end of the
// reference range. Restore just these known splits without editing the archive.
function displayRow(row: LabRow) {
  if (row.source !== "function_health") return row;
  const prefix =
    row.unit === "g/dL" && /^(T4, FREE|TESTOSTERONE, TOTAL, MS)$/i.test(row.marker)
      ? "n"
      : row.unit === "U/L" && /^TSH$/i.test(row.marker)
        ? "mI"
        : "";
  if (!prefix || !row.reference.endsWith(" " + prefix)) return row;
  return {
    ...row,
    reference: row.reference.slice(0, -prefix.length - 1).trimEnd(),
    unit: prefix + row.unit,
  };
}

const quantity = /^([<>≤≥]=?)?\s*([+-]?(?:(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?)$/i;
const decimal = "[+-]?(?:\\d+(?:\\.\\d*)?|\\.\\d+)";
const interval = new RegExp("^(" + decimal + ")\\s*(?:-|–|—|to)\\s*(" + decimal + ")$", "i");
const cutoff = new RegExp("^(<=|>=|<|>|≤|≥)?\\s*(" + decimal + ")$");
export type Band = { low?: number; high?: number; sign?: string };
export function parseBand(raw: string, unit: string): Band | null {
  let text = raw
    .trim()
    .replace(/^NEG +/i, "-")
    .replaceAll("−", "-")
    .replace(/([<>])\s*or\s*=/i, "$1=");
  if (unit && text.endsWith(unit)) text = text.slice(0, -unit.length).trimEnd();
  const pair = interval.exec(text);
  if (pair)
    return +pair[1] <= +pair[2] && Number.isFinite(+pair[1]) && Number.isFinite(+pair[2])
      ? { low: +pair[1], high: +pair[2] }
      : null;
  const one = cutoff.exec(text);
  if (!one || !Number.isFinite(+one[2])) return null;
  const sign = one[1]?.replace(">=", "≥").replace("<=", "≤");
  return !sign
    ? { low: +one[2], high: +one[2] }
    : sign === ">" || sign === "≥"
      ? { low: +one[2], sign }
      : { high: +one[2], sign };
}

const urineNames = new Map(
  Object.entries({
    BILI: "Bilirubin",
    BLOOD: "Occult blood",
    CLARITY: "Appearance",
    "LEUKOCYTE ESTERASE, UR": "Leukocyte esterase",
    "PROTEIN-UA": "Protein",
  }),
);
export function labResult(row: LabRow) {
  const r = displayRow(row);
  const report = r.report;
  const specimen = r.specimen || report?.specimen || "";
  const method = r.method || report?.method || "";
  const panel = r.panel || report?.panel || "";
  const reported = report?.reportedName || r.marker;
  let unitLabel = unitName(report?.reportUnit === "-" ? "ratio" : report?.reportUnit || r.unit);
  if (reported === "INR" && !unitLabel) unitLabel = "ratio";
  if (reported === "CREATININE (MG/DL), UR" && !unitLabel) unitLabel = "mg/dL";
  let raw = r.marker.trim();
  if (r.code === "estrad" && reported === "Estradiol") raw = "Estradiol";
  if (r.code === "vitd" && report) raw = "Vitamin D, 25-OH total";
  if (
    (specimen === "Urine" &&
      panel.startsWith("Urinalysis") &&
      !raw.endsWith("· urine") &&
      raw !== "Urine Culture Reflex") ||
    (/^(RBC|WBC)$/.test(raw) && unitLabel === "/HPF")
  )
    raw = (urineNames.get(raw.toUpperCase()) || raw) + " · urine";
  if (raw === "RBC" && unitLabel === "M/uL") raw = "Red blood cell count";
  if (raw === "WBC" && unitLabel === "K/uL") raw = "White blood cell count";
  const label = aliases.get(normalize(raw)) ?? raw;
  const ranges = guidance(r);
  const match = quantity.exec(r.value.trim());
  const value = match ? Number(match[2].replaceAll(",", "")) : NaN;
  const sortValue = Number.isFinite(value) ? value : null;
  // Same quantity, different specimen/method or scale stays a separate chart.
  const assay =
    method ||
    (/, MS$/i.test(raw)
      ? "Mass spectrometry"
      : /,IA$/i.test(raw)
        ? "Immunoassay"
        : /^calculated /i.test(raw)
          ? "Calculated"
          : "");
  const sensitive =
    /testosterone|estradiol|estrogen|25-OH|eGFR|LDL cholesterol|Cortisol|TSH|Free T4|insulin|hs-CRP/i.test(
      label,
    );
  const series = [specimen, assay, !assay && sensitive ? r.provider : ""].filter(Boolean).join(" · ");
  const key = JSON.stringify([normalize(label), unitLabel, normalize(series)]);
  const scale = report?.reportUnit || r.unit;
  const reference = ranges.original;
  const bands = {
    reference: parseBand(reference, scale),
    performance: parseBand(ranges.performance, scale),
    clinical: parseBand(ranges.clinical, scale),
  };
  return {
    ...r,
    raw: row,
    reported,
    specimen,
    method: assay,
    panel,
    series,
    key,
    label,
    unitLabel,
    ranges,
    bands,
    sortValue,
    exact: match?.[1] ? null : sortValue,
  };
}
export type LabResult = ReturnType<typeof labResult>;
export function byValue(ascending: boolean) {
  const direction = ascending ? 1 : -1;
  return (a: LabResult, b: LabResult) => {
    if (a.sortValue === null && b.sortValue !== null) return 1;
    if (b.sortValue === null && a.sortValue !== null) return -1;
    const delta =
      a.sortValue === null || b.sortValue === null
        ? a.value.localeCompare(b.value, "en", { numeric: true, sensitivity: "base" })
        : a.sortValue - b.sortValue;
    return direction * delta || b.date.localeCompare(a.date) || a.label.localeCompare(b.label);
  };
}
