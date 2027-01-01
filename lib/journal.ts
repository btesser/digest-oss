import { strategyInput } from "./strategy-schema";
import { z } from "zod/v3";
import { mealInput } from "@/lib/meal";
import { doseInput } from "@/lib/dose";
import { nutrientProfileInput } from "@/lib/nutrients";
export const mealSupplementInput = z.object({
  id: z.string().uuid(),
  substanceId: z.string().uuid().optional(),
  name: z.string().trim().min(1).max(180),
  doseRecord: doseInput,
  nutrientProfile: nutrientProfileInput.optional(),
  change: z.enum(["taken", "planned", "skipped"]),
});
export type MealSupplement = z.infer<typeof mealSupplementInput>;
export const stoolColors = [
  "brown",
  "light_brown",
  "dark_brown",
  "green",
  "yellow",
  "orange",
  "red",
  "black",
  "pale",
  "mixed",
  "other",
  "uncertain",
] as const;
export const stoolColorLabels: Record<(typeof stoolColors)[number], string> = {
  brown: "Brown",
  light_brown: "Light brown",
  dark_brown: "Dark brown",
  green: "Green",
  yellow: "Yellow",
  orange: "Orange",
  red: "Red",
  black: "Black",
  pale: "Pale / clay / white",
  mixed: "Mixed",
  other: "Other",
  uncertain: "Uncertain",
};
export const kinds = ["meal", "stool", "symptom", "medication"] as const;
export type Kind = (typeof kinds)[number];
export const entryInput = z.object({
  id: z.string().uuid(),
  kind: z.enum(kinds),
  title: z.string().trim().min(1).max(180),
  occurredAt: z.string().datetime({ offset: true }),
  photoId: z.string().uuid().nullable().default(null),
  notes: z.string().max(5000).default(""),
  details: z.object({
    mealType: z.enum(["meal", "snack"]).optional(),
    enzymeCount: z.number().int().min(0).max(100).nullable().optional(),
    enzymeConfirmed: z.boolean().optional(),
    fodzyme: z.boolean().nullable().optional(),
    lactaid: z.boolean().nullable().optional(),
    bristol: z.number().int().min(1).max(7).nullable().optional(),
    stoolColor: z.enum(stoolColors).nullable().optional(),
    cannabisStrain: z.string().trim().max(180).optional(),
    cannabisAmount: z.string().trim().max(180).optional(),
    thcMg: z.number().finite().nonnegative().max(100000).nullable().optional(),
    cbdMg: z.number().finite().nonnegative().max(100000).nullable().optional(),
    blood: z.enum(["uncertain", "possible", "none_apparent"]).optional(),
    oiliness: z.enum(["uncertain", "apparent", "none_apparent"]).optional(),
    floating: z.enum(["uncertain", "apparent", "none_apparent"]).optional(),
    urgency: z.enum(["none", "mild", "moderate", "severe"]).nullable().optional(),
    straining: z.boolean().nullable().optional(),
    pain: z.boolean().nullable().optional(),
    wiping: z.boolean().nullable().optional(),
    symptoms: z.array(z.string().max(100)).max(100).optional(),
    severity: z.number().int().min(0).max(10).optional(),
    doseRecord: doseInput.optional(),
    nutrientProfile: nutrientProfileInput.optional(),
    intakeId: z.string().uuid().optional(),
    supplements: z.array(mealSupplementInput).max(20).optional(),
    substanceId: z.string().uuid().optional(),
    substanceCategory: z.enum(["medicine", "supplement", "peptide", "cannabis", "other"]).optional(),
    route: z.string().max(80).optional(),
    formulation: z.string().max(300).optional(),
    doseAmount: z.number().nonnegative().finite().nullable().optional(),
    doseUnit: z.string().max(60).optional(),
    linkedMealId: z.string().uuid().nullable().optional(),
    source: z.enum(["app", "chatgpt", "foodmarble"]).optional(),
    foodMarbleRatings: z
      .array(
        z.object({
          created: z.number(),
          occurred: z.number(),
          label: z.string().max(100),
          score: z.number().min(0).max(10),
        }),
      )
      .max(100)
      .optional(),
    sourceText: z.string().max(3000).optional(),
    medication: z.string().max(180).optional(),
    dose: z.string().max(180).optional(),
    change: z.enum(["started", "stopped", "dose_changed", "taken", "skipped", "planned"]).optional(),
    interpretationAppliedAt: z.string().datetime({ offset: true }).optional(),
    analysisStatus: z.enum(["not_analyzed", "user_reviewed"]).default("not_analyzed"),
    ingredients: z.array(z.string().max(200)).max(120).optional(),
    meal: mealInput.optional(),
    referencePhotoIds: z.array(z.string().uuid()).max(12).optional(),
    reusedMealId: z.string().uuid().optional(),
  }),
  conversation: z
    .array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().max(5000) }))
    .max(50)
    .default([]),
});
export type JournalInput = z.infer<typeof entryInput>;
export type JournalEntry = JournalInput & {
  createdAt: string;
  updatedAt: string;
  aiReview?: {
    source?: "chatgpt" | "api";
    summary: string;
    suggestions: Record<string, unknown>;
    uncertainties: string[];
    reviewedAt: string;
  } | null;
};
export const preferencesInput = z.object({
  strategy: strategyInput.optional(),
  name: z.string().max(60).default(""),
  timezone: z
    .literal(process.env.NEXT_PUBLIC_DIGEST_TIMEZONE || "UTC")
    .default(process.env.NEXT_PUBLIC_DIGEST_TIMEZONE || "UTC"),
  mealEnzymes: z.number().int().min(0).max(100).default(0),
  snackEnzymes: z.number().int().min(0).max(100).default(0),
  enzymeBrand: z.string().max(100).default("Enzymes"),
  enzymeStrength: z.number().int().min(1).max(1000000).nullable().default(null),
  mealReminders: z.boolean().default(true),
  eveningReminder: z.boolean().default(true),
  symptomReminder: z.boolean().default(true),
  windows: z
    .array(
      z.object({
        label: z.string().max(30),
        start: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
        end: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
      }),
    )
    .length(3)
    .default([
      { label: "Breakfast", start: "09:00", end: "12:00" },
      { label: "Lunch", start: "12:00", end: "16:00" },
      { label: "Dinner", start: "18:00", end: "22:00" },
    ]),
  eveningTime: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
    .default("22:30"),
  hideStoolPhotos: z.boolean().default(true),
  monthlyBudget: z.number().min(0).max(20).default(20),
});
export type Preferences = z.infer<typeof preferencesInput>;
export const defaultPreferences: Preferences = preferencesInput.parse({});
export const bristolLabels = [
  "",
  "Hard pellets",
  "Lumpy sausage",
  "Cracked sausage",
  "Smooth & soft",
  "Soft blobs",
  "Mushy pieces",
  "Watery",
];
const journalDayFormat = new Intl.DateTimeFormat("en-CA", {
  timeZone: process.env.NEXT_PUBLIC_DIGEST_TIMEZONE || "UTC",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
export function dateKey(value: string | Date = new Date()) {
  return journalDayFormat.format(new Date(value));
}
