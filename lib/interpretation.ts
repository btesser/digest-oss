import { mealInput, mealIngredients, normalizeMeal } from "@/lib/meal";
import { stoolColors, type JournalInput } from "@/lib/journal";
// AI confidence/evidence is retained. Applying an interpretation does not confirm
// that a before-meal portion was eaten, or that any medicine was taken.
export function applyInterpretation(
  entry: JournalInput,
  review: { suggestions: Record<string, unknown>; reviewedAt: string },
): JournalInput {
  const s = review.suggestions,
    next: JournalInput = structuredClone(entry);
  let applied = false;
  const meal = mealInput.safeParse(s.meal);
  if (entry.kind === "meal" && meal.success) {
    applied = true;
    next.details.meal = normalizeMeal(meal.data);
    next.details.ingredients = mealIngredients(meal.data);
    if (typeof s.title === "string" && s.title.trim()) next.title = s.title.slice(0, 180);
  }
  if (entry.kind === "stool") {
    if (stoolColors.includes(s.stoolColor as (typeof stoolColors)[number])) {
      next.details.stoolColor = s.stoolColor as (typeof stoolColors)[number];
      applied = true;
    }
    if (typeof s.bristol === "number" && Number.isInteger(s.bristol) && s.bristol >= 1 && s.bristol <= 7) {
      next.details.bristol = s.bristol;
      applied = true;
    }
    if (["uncertain", "possible", "none_apparent"].includes(s.blood as string)) {
      next.details.blood = s.blood as typeof next.details.blood;
      applied = true;
    }
    for (const k of ["oiliness", "floating"] as const)
      if (["uncertain", "apparent", "none_apparent"].includes(s[k] as string)) {
        next.details[k] = s[k] as (typeof next.details)[typeof k];
        applied = true;
      }
  }
  if (applied) next.details.interpretationAppliedAt = review.reviewedAt;
  return next;
}
