import { z } from "zod/v3";
import { doseInput } from "@/lib/dose";
import { nutrientProfileInput } from "@/lib/nutrients";
export const substanceCategories = ["medicine", "supplement", "peptide", "cannabis", "other"] as const;
export const substanceInput = z.object({
  id: z.string().uuid(),
  name: z.string().trim().min(1).max(180),
  category: z.enum(substanceCategories),
  status: z
    .enum(["current", "as_needed", "historical", "purchased", "discussed", "unconfirmed", "archived"])
    .default("unconfirmed"),
  dosePreset: doseInput.optional(),
  nutrientProfile: nutrientProfileInput.optional(),
  formulation: z.string().max(300).default(""),
  usualDose: z.string().max(180).default(""),
  route: z.string().max(80).default(""),
  schedule: z.string().max(300).default(""),
  notes: z.string().max(3000).default(""),
  sourceNote: z.string().max(1000).default(""),
  confirmedAt: z.string().datetime({ offset: true }).nullable().default(null),
});
export type Substance = z.infer<typeof substanceInput> & { createdAt: string; updatedAt: string };
export const statusLabels: Record<Substance["status"], string> = {
  current: "Current",
  as_needed: "As needed",
  historical: "Previously reported",
  purchased: "Purchased; use unconfirmed",
  discussed: "Discussed only",
  unconfirmed: "Needs confirmation",
  archived: "Archived",
};
