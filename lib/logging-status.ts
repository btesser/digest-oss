import { type JournalInput } from "@/lib/journal";
import { macroKeys } from "@/lib/meal";
// Reporting only: unknown nutrients are never turned into fabricated values.
export function loggingStatus(entry: JournalInput) {
  const m = entry.details.meal,
    photoCount = new Set([entry.photoId, ...(entry.details.referencePhotoIds || [])].filter(Boolean)).size;
  if (entry.kind !== "meal") return { status: "recorded", photoCount };
  if (!m?.components.length)
    return {
      status: "needs_breakdown",
      structuredMeal: false,
      photoCount,
      nextStep:
        "Not a complete meal log. Analyze in this ChatGPT conversation, save the full details.meal or suggestions.meal (components, quantities, macros and supported micronutrients), attach supplied photos, then read back. Do not report a food-name list as completed nutrition. No app AI API call is required for ChatGPT-side analysis.",
    };
  const missingMacros = m.components.flatMap((c) =>
      macroKeys.filter((k) => c.macros[k] === null).map((k) => `${c.name}: ${k}`),
    ),
    missingMicronutrients = m.components.filter((c) => !c.micronutrients?.length).map((c) => c.name);
  return {
    status: missingMacros.length || missingMicronutrients.length ? "recorded_with_unknowns" : "recorded",
    structuredMeal: true,
    photoCount,
    missingMacros,
    componentsWithoutMicronutrients: missingMicronutrients,
    incompleteIngredientLists: m.components.filter((c) => !c.ingredients_complete).map((c) => c.name),
    notice:
      "All known/supported amounts should be recorded; unknown composition is not zero. Photos and packaging do not prove exact portions or proprietary ingredients.",
  };
}
