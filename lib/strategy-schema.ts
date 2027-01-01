import { z } from "zod/v3";
import { nutrientKeys, type NutrientKey } from "./nutrients";

const date = z.string().date();
const amount = z.number().finite().positive().max(1e9);
const energy = z.number().int().positive().max(50000);
const kg = z.number().finite().positive().max(1000);
export const bodyFields = {
  weight: ["Weight", "kg"],
  body_fat_percentage: ["Body fat", "%"],
  waist: ["Waist", "cm"],
  hips: ["Hips", "cm"],
  chest: ["Chest", "cm"],
  arm: ["Upper arm", "cm"],
  thigh: ["Thigh", "cm"],
  neck: ["Neck", "cm"],
  calf: ["Calf", "cm"],
  shoulders: ["Shoulders", "cm"],
} as const;
export type BodyKey = keyof typeof bodyFields;
const bodyInput = z
  .record(z.enum(Object.keys(bodyFields) as [BodyKey, ...BodyKey[]]), kg)
  .refine((row) => (row.body_fat_percentage ?? 0) <= 100);
const targets = z.record(z.enum(nutrientKeys as [NutrientKey, ...NutrientKey[]]), amount);
export const planInput = z.object({
  start: date,
  mode: z.enum(["maintain", "gain", "lose", "manual"]),
  calories: energy,
  adjustment: z.number().int().min(0).max(2000),
  goalKg: kg.optional(),
  startKg: kg.optional(),
  targets,
  carbBalance: z.boolean(),
  // Weights are normalized to preserve the weekly budget.
  shares: z.array(z.number().int().min(50).max(150)).length(7),
});
export const strategyInput = z.object({
  revision: z.number().int().nonnegative().default(0),
  unit: z.enum(["kg", "lb"]).default("lb"),
  plans: z.array(planInput).max(1000).default([]),
  checkins: z
    .array(
      z.object({
        day: date,
        estimate: energy.optional(),
        target: energy.optional(),
        note: z.string().max(400),
        decision: z.enum(["keep", "update"]),
      }),
    )
    .max(3000)
    .default([]),
  watch: z.array(z.string().trim().min(1).max(80)).max(60).default([]),
  days: z.record(date, z.union([z.enum(["partial", "complete"]), energy])).default({}),
  photos: z
    .array(z.object({ day: date, id: z.string().uuid(), view: z.enum(["Front", "Side", "Back", "Other"]) }))
    .max(3000)
    .default([]),
  body: z.record(date, bodyInput).default({}),
  checkDay: z.number().int().min(0).max(6).default(0),
});
export type Strategy = z.infer<typeof strategyInput>;
export type Plan = z.infer<typeof planInput>;
export const emptyStrategy = strategyInput.parse({});
