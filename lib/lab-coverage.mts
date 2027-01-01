import type { LabResult } from "./lab-results.mts";

export function coverage(rows: LabResult[]) {
  const original = rows.filter((r) => r.ranges.original).length;
  return {
    labels: new Set(rows.map((r) => r.label)).size,
    series: new Set(rows.map((r) => r.key)).size,
    results: rows.length,
    original,
    other: rows.length - original,
    performance: rows.filter((r) => r.ranges.performance).length,
    clinical: rows.filter((r) => r.ranges.clinical).length,
  };
}

export function recordKind(label: string) {
  if (
    [
      "DIFF METHOD",
      "SPECIMEN TYPE",
      "PATIENT STATUS",
      "Urine Culture Reflex",
      "ST PANCR ELAST INTP",
      "PAIN MANAGEMENT DRUG PANEL",
      "EER PAIN MGT DRUG PANEL HIGH RES/EMIT UUFEER",
    ].includes(label)
  )
    return "Report field";
  if (["Rythm score", "Biological age"].includes(label)) return "Vendor score";
  if (
    /^(Atrial Rate|Ventricular Rate EKG\/MIN|P Axis|T Wave Axis|R Wave Axis|QT Interval|QTC Interval|PR Interval|QRS Duration)$/.test(
      label,
    )
  )
    return "ECG";
  return "Lab test";
}
