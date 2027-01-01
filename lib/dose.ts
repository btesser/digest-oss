import { z } from "zod/v3";
const positive = z.number().finite().positive().max(1e12);
export const dilutionInput = z.object({
  substanceAmount: positive.nullable(),
  amountUnit: z.enum(["mg", "mcg", "g"]),
  finalVolumeMl: positive.nullable(),
  volumePerUnitMl: positive.nullable(),
});
export const doseInput = z
  .object({
    amountPerUnit: z.number().finite().nonnegative().max(1e12).nullable(),
    amountUnit: z.string().trim().max(60),
    unitName: z.string().trim().min(1).max(60),
    numberOfUnits: z.number().finite().nonnegative().max(1e9).nullable(),
    dilution: dilutionInput.nullable(),
  })
  .superRefine((v, ctx) => {
    if (v.dilution) {
      if (v.dilution.substanceAmount === null || v.dilution.finalVolumeMl === null)
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Enter the prepared solution’s substance amount and final volume.",
        });
      if (v.unitName.toLowerCase() !== "ml" && v.dilution.volumePerUnitMl === null)
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Enter the recorded mL per unit; no scale is assumed.",
        });
    } else if (v.amountPerUnit !== null && !v.amountUnit)
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Add a strength unit such as mg or mcg." });
  });
export type DoseRecord = z.infer<typeof doseInput>;
export const blankDose = (): DoseRecord => ({
  amountPerUnit: null,
  amountUnit: "",
  unitName: "unit",
  numberOfUnits: null,
  dilution: null,
});
export function normalizeDose(value: unknown): DoseRecord {
  const v = doseInput.parse(value);
  if (v.dilution) {
    const d = v.dilution;
    if (v.unitName.toLowerCase() === "ml") d.volumePerUnitMl = 1;
    v.amountPerUnit = precise((d.substanceAmount! / d.finalVolumeMl!) * d.volumePerUnitMl!);
    v.amountUnit = d.amountUnit;
  }
  return doseInput.parse(v);
}
const precise = (n: number) => Number(n.toPrecision(12));
export function doseTotal(v: DoseRecord) {
  return v.amountPerUnit !== null && v.numberOfUnits !== null
    ? precise(v.amountPerUnit * v.numberOfUnits)
    : null;
}
export function doseSummary(v: DoseRecord) {
  const total = doseTotal(v);
  return `${v.numberOfUnits ?? "Unknown count"} ${v.unitName}${total !== null ? ` · ${total} ${v.amountUnit} total` : ""}`;
}
