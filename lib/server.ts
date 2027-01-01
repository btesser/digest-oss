import { createHash } from "node:crypto";
import { applyFoodNames, foodAliases, peptideAliasResolver } from "./food-aliases.mts";
import { photoReviewProvider } from "./codex-photo-review";
import { getChatGPTUser } from "@/app/chatgpt-auth";
import { privatePhotos } from "./private-photos.mts";
import { and, eq, desc, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { aiSessions, entries, photos, substances, foods, preferences } from "@/db/schema";
import { entryInput, type JournalEntry, type JournalInput } from "@/lib/journal";
import { normalizeDose, doseTotal, doseSummary } from "@/lib/dose";
import { substanceInput, type Substance } from "@/lib/substances";
import { inferNutrientProfile } from "@/lib/daily-nutrition";
import { type NutrientProfile } from "@/lib/nutrients";
import { type DoseRecord as Dose } from "@/lib/dose";
import { normalizeMeal } from "@/lib/meal";
import { resolveMealFoods } from "@/lib/food-server";
import { ZodError } from "zod/v3";
// Stored legacy offsets are valid ISO instants but do not sort lexically.
// Compare before LIMIT so older offset-form records are not dropped.
export const entryTimeOrder = [
  desc(sql`julianday(${entries.occurredAt})`),
  desc(sql`julianday(${entries.createdAt})`),
  desc(entries.id),
];
export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
export async function owner() {
  const user = await getChatGPTUser();
  if (user) return user.userId;
  throw new HttpError(401, "Sign in to access your private journal.");
}
export function guardOrigin(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin || origin !== (process.env.DIGEST_WEB_ORIGIN ?? new URL(request.url).origin))
    throw new HttpError(403, "This request must come from your journal.");
}
export function json(value: unknown, status = 200) {
  return Response.json(value, {
    status,
    headers: { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" },
  });
}
export function fail(error: unknown) {
  if (error instanceof ZodError)
    return json(
      { error: "Please check the entry fields.", fields: error.issues.map((i) => i.path.join(".")) },
      400,
    );
  if (error instanceof HttpError) return json({ error: error.message }, error.status);
  console.error("Journal request failed");
  return json(
    { error: "Your journal could not be reached. Your unsaved entry is still open; please retry." },
    500,
  );
}
export function parseEntry(row: typeof entries.$inferSelect): JournalEntry {
  const details: JournalEntry["details"] = JSON.parse(row.details);
  const title = details.meal ? applyFoodNames(details.meal, foodAliases(row.userId), row.title) : row.title;
  return {
    ...row,
    title: title ?? row.title,
    kind: row.kind as JournalEntry["kind"],
    details,
    conversation: JSON.parse(row.conversation),
    aiReview: row.aiReview ? JSON.parse(row.aiReview) : null,
  };
}
export function entryPhotoIds(value: Pick<JournalInput, "photoId" | "details">) {
  return [
    ...new Set(
      [value.photoId, ...(value.details.referencePhotoIds || [])].filter((id): id is string => Boolean(id)),
    ),
  ];
}
export async function photoInUse(userId: string, id: string) {
  const pref = await getDb().select().from(preferences).where(eq(preferences.userId, userId)).get();
  if (pref && JSON.parse(pref.value).strategy?.photos?.some((p: { id: string }) => p.id === id))
    return true;
  const rows = await getDb().select().from(entries).where(eq(entries.userId, userId));
  const foodRows = await getDb().select().from(foods).where(eq(foods.userId, userId));
  if (
    foodRows.some((row) => {
      const f = JSON.parse(row.value);
      return f.photoId === id || (f.labelPhotoIds || []).includes(id);
    })
  )
    return true;
  return rows.some((row) =>
    entryPhotoIds({ photoId: row.photoId, details: JSON.parse(row.details) }).includes(id),
  );
}
export async function deleteUnusedPhoto(userId: string, id: string) {
  if (await photoInUse(userId, id)) return false;
  const db = getDb();
  const p = await db
    .select()
    .from(photos)
    .where(and(eq(photos.id, id), eq(photos.userId, userId)))
    .get();
  if (p) {
    await bucket().delete(p.objectKey);
    await db.delete(photos).where(eq(photos.id, p.id));
  }
  return true;
}
const substanceKey = (name: string) => name.trim().toLowerCase().replace(/\s+/g, " ");
function loggedSubstanceId(userId: string, name: string, category: string, formulation: string) {
  const hex = createHash("sha256")
    .update(
      JSON.stringify(["logged-substance", userId, substanceKey(name), category, substanceKey(formulation)]),
    )
    .digest("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-8${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}
export async function saveEntry(
  userId: string,
  payload: unknown,
  options: { rememberDoseDefaults?: boolean } = {},
) {
  const value = entryInput.parse(payload);
  value.occurredAt = new Date(value.occurredAt).toISOString();
  if (value.details.meal) value.details.meal = normalizeMeal(value.details.meal);
  const db = getDb();
  if (value.details.doseRecord) {
    value.details.doseRecord = normalizeDose(value.details.doseRecord);
    value.details.doseAmount = doseTotal(value.details.doseRecord);
    value.details.doseUnit = value.details.doseRecord.amountUnit;
    value.details.dose = doseSummary(value.details.doseRecord);
  }
  if (
    value.details.doseAmount !== undefined &&
    value.details.doseAmount !== null &&
    !value.details.doseUnit?.trim()
  )
    throw new HttpError(400, "Add the unit for the numeric amount.");
  for (const photoId of entryPhotoIds(value)) {
    const p = await db
      .select()
      .from(photos)
      .where(and(eq(photos.id, photoId), eq(photos.userId, userId)))
      .get();
    if (!p) throw new HttpError(400, "That photo is unavailable.");
  }
  if (value.details.substanceId) {
    const s = await db
      .select()
      .from(substances)
      .where(and(eq(substances.id, value.details.substanceId), eq(substances.userId, userId)))
      .get();
    if (!s) throw new HttpError(400, "That medicine, supplement or peptide is unavailable.");
  }
  if (value.details.linkedMealId) {
    const m = await db
      .select()
      .from(entries)
      .where(
        and(
          eq(entries.id, value.details.linkedMealId),
          eq(entries.userId, userId),
          eq(entries.kind, "meal"),
        ),
      )
      .get();
    if (!m) throw new HttpError(400, "That meal is unavailable.");
  }
  const prior = await db.select().from(entries).where(eq(entries.id, value.id)).get();
  if (prior && prior.userId !== userId) throw new HttpError(404, "Entry not found.");
  const previousDetails = prior ? JSON.parse(prior.details) : null;
  if (previousDetails?.source === "foodmarble") {
    value.kind = "symptom";
    value.details.source = "foodmarble";
    value.details.symptoms = previousDetails.symptoms;
    value.details.foodMarbleRatings = previousDetails.foodMarbleRatings;
    delete value.details.severity;
  } else if (value.details.source === "foodmarble" || value.details.foodMarbleRatings) {
    throw new HttpError(400, "FoodMarble ratings must come from the sync.");
  }
  const catalogRows = await db.select().from(substances).where(eq(substances.userId, userId));
  const registry = catalogRows.map((row) => ({ row, item: JSON.parse(row.value) as Substance }));
  const resolvePeptide = peptideAliasResolver(userId);
  const details = value.details;
  const medication = details.medication?.trim();
  let matchedSubstance = registry.find(({ item }) => item.id === details.substanceId);
  let ambiguousSubstance = false;
  if (
    value.kind === "medication" &&
    medication &&
    (!prior ||
      medication !== previousDetails?.medication ||
      details.formulation !== previousDetails?.formulation)
  ) {
    const peptide =
      !details.substanceCategory || details.substanceCategory === "peptide"
        ? resolvePeptide(medication, details.formulation)
        : undefined;
    const active = registry.filter(
      ({ item }) =>
        item.status !== "archived" &&
        (!details.substanceCategory || details.substanceCategory === item.category),
    );
    const isPeptideMatch = (item: (typeof registry)[number]["item"]) =>
      peptide &&
      item.category === "peptide" &&
      resolvePeptide(item.name, item.formulation)?.name === peptide.name;
    const byPreference = active.find(
      ({ item }) => item.id === peptide?.preferredId && isPeptideMatch(item),
    );
    const matches = active.filter(({ item }) =>
      peptide
        ? isPeptideMatch(item)
        : substanceKey(item.name) === substanceKey(medication) &&
          (!details.formulation?.trim() ||
            substanceKey(item.formulation ?? "") === substanceKey(details.formulation)),
    );
    matchedSubstance ??= byPreference ?? (matches.length === 1 ? matches[0] : undefined);
    ambiguousSubstance = !matchedSubstance && matches.length > 1;
    const saved = matchedSubstance?.item;
    const name =
      peptide && (!saved || isPeptideMatch(saved))
        ? peptide.name
        : saved && matches.some(({ item }) => item.id === saved.id)
          ? saved.name
          : medication;
    details.medication = name;
    if (saved) {
      details.substanceId = saved.id;
      details.substanceCategory ??= saved.category;
    } else if (peptide) details.substanceCategory = "peptide";
    const oldTitle = value.title;
    if (oldTitle === medication || oldTitle.startsWith(medication + " — ")) {
      const title = name + oldTitle.slice(medication.length);
      if (title.length <= 180) value.title = title;
    }
  }

  const profileFor = (
    name: string,
    dose: Dose | undefined,
    explicit: NutrientProfile | undefined,
    substanceId?: string,
  ) => {
    const catalog = substanceId ? catalogRows.find((s) => s.id === substanceId) : undefined;
    if (substanceId && !catalog) throw new HttpError(400, "That saved substance is unavailable.");
    const saved = explicit ?? (catalog ? JSON.parse(catalog.value).nutrientProfile : undefined);
    const profile = saved?.derivedFromDose
      ? inferNutrientProfile(name, dose)
      : (saved ?? inferNutrientProfile(name, dose));
    if (profile && dose && profile.unitName.trim().toLowerCase() !== dose.unitName.trim().toLowerCase())
      throw new HttpError(
        400,
        "Nutrient amounts are for a different unit. Update the product nutrient profile or use its recorded unit.",
      );
    return profile;
  };
  if (value.kind === "medication") {
    // Omitted composition on updates preserves history; new events snapshot the product.
    const old = prior ? JSON.parse(prior.details) : undefined;
    const sameProduct =
      old && old.medication === value.details.medication && old.substanceId === value.details.substanceId;
    value.details.nutrientProfile =
      value.details.nutrientProfile ??
      (sameProduct ? old?.nutrientProfile : undefined) ??
      profileFor(
        value.details.medication || value.title,
        value.details.doseRecord,
        undefined,
        value.details.substanceId,
      );
    value.details.nutrientProfile = profileFor(
      value.details.medication || value.title,
      value.details.doseRecord,
      value.details.nutrientProfile,
    );
  }
  if (value.details.intakeId) {
    if (value.kind !== "medication" || !value.details.linkedMealId)
      throw new HttpError(400, "A shared intake ID must link a medication event to its meal.");
    const linked = await db
      .select()
      .from(entries)
      .where(and(eq(entries.id, value.details.linkedMealId), eq(entries.userId, userId)))
      .get();
    if (
      !linked ||
      !(JSON.parse(linked.details).supplements || []).some(
        (s: { id: string }) => s.id === value.details.intakeId,
      )
    )
      throw new HttpError(400, "That intake is not recorded on the linked meal.");
    const doses = await db
      .select()
      .from(entries)
      .where(and(eq(entries.userId, userId), eq(entries.kind, "medication")));
    if (
      doses.some(
        (e) => e.id !== value.id && (JSON.parse(e.details).intakeId || e.id) === value.details.intakeId,
      )
    )
      throw new HttpError(
        400,
        "That intake already has a standalone event. Correct the existing event instead.",
      );
  }
  if (value.details.supplements?.length) {
    if (value.kind !== "meal") throw new HttpError(400, "Meal supplements belong on a meal or snack.");
    const ids = value.details.supplements.map((s) => s.id);
    if (new Set(ids).size !== ids.length) throw new HttpError(400, "Each intake needs its own ID.");
    const otherMeals = await db
      .select()
      .from(entries)
      .where(and(eq(entries.userId, userId), eq(entries.kind, "meal")));
    if (
      otherMeals.some(
        (m) =>
          m.id !== value.id &&
          (JSON.parse(m.details).supplements || []).some((s: { id: string }) => ids.includes(s.id)),
      )
    )
      throw new HttpError(400, "That supplement intake is already saved on another meal.");
    const old = prior ? JSON.parse(prior.details).supplements || [] : [];
    for (const intake of value.details.supplements) {
      const previous = old.find(
        (s: { id: string; name: string; substanceId?: string }) =>
          s.id === intake.id && s.name === intake.name && s.substanceId === intake.substanceId,
      );
      if (!intake.substanceId && !previous) {
        const matches = registry.filter(
          ({ item }) =>
            item.status !== "archived" &&
            item.category === "supplement" &&
            substanceKey(item.name) === substanceKey(intake.name),
        );
        if (matches.length === 1) {
          intake.substanceId = matches[0].item.id;
          intake.name = matches[0].item.name;
        }
      }
      intake.doseRecord = normalizeDose(intake.doseRecord);
      intake.nutrientProfile = profileFor(
        intake.name,
        intake.doseRecord,
        intake.nutrientProfile ?? previous?.nutrientProfile,
        intake.substanceId,
      );
    }
  }
  const now = new Date().toISOString();
  const session = await db
    .select()
    .from(aiSessions)
    .where(and(eq(aiSessions.entryId, value.id), eq(aiSessions.userId, userId)))
    .get();
  const trusted: { role: "user" | "assistant"; content: string }[] = session
    ? JSON.parse(session.conversation)
    : prior
      ? JSON.parse(prior.conversation)
      : [];
  const extra = value.conversation.filter(
    (m) => m.role === "user" && !trusted.some((t) => t.role === "user" && t.content === m.content),
  );
  const conversation = [...trusted, ...extra].slice(-50);
  let remembered: typeof substances.$inferInsert | undefined;
  if (
    value.kind === "medication" &&
    value.details.doseRecord &&
    !ambiguousSubstance &&
    (options.rememberDoseDefaults ?? !prior)
  ) {
    if (!value.details.medication?.trim()) throw new HttpError(400, "Enter the substance name.");
    const match = matchedSubstance?.row;
    const previous = matchedSubstance?.item;
    const category = value.details.substanceCategory || previous?.category || "medicine";
    const eventName = value.details.medication.trim();
    const formulation = value.details.formulation ?? previous?.formulation ?? "";
    const s = substanceInput.parse({
      ...previous,
      id: match?.id ?? loggedSubstanceId(userId, eventName, category, formulation),
      name: previous?.name ?? eventName,
      category,
      formulation,
      route: value.details.route ?? previous?.route ?? "",
      dosePreset: value.details.doseRecord,
      nutrientProfile: value.details.nutrientProfile ?? previous?.nutrientProfile,
      usualDose: doseSummary(value.details.doseRecord),
      sourceNote:
        previous?.sourceNote || "Saved from a user-recorded event; defaults are not proof of future use.",
    });
    value.details.substanceId = s.id;
    remembered = {
      id: s.id,
      userId,
      value: JSON.stringify(s),
      createdAt: match?.createdAt ?? now,
      updatedAt: now,
    };
  }
  if (value.details.meal) {
    const components = value.details.meal.components;
    const singleFoodTitle =
      components.length === 1 && substanceKey(value.title) === substanceKey(components[0].name);
    value.details.meal = await resolveMealFoods(
      userId,
      value.details.meal,
      value.photoId,
      value.details.referencePhotoIds || [],
      { normalizeNames: !prior },
    );
    if (singleFoodTitle) value.title = value.details.meal.components[0].name;
  }
  const data = {
    ...value,
    conversation: JSON.stringify(conversation),
    details: JSON.stringify(value.details),
    aiReview: session?.review ?? prior?.aiReview ?? null,
    userId,
    updatedAt: now,
    createdAt: prior?.createdAt ?? now,
  };
  const write = prior
    ? db
        .update(entries)
        .set(data)
        .where(and(eq(entries.id, value.id), eq(entries.userId, userId)))
    : db.insert(entries).values(data);
  if (remembered)
    await db.batch([
      write,
      db
        .insert(substances)
        .values(remembered)
        .onConflictDoUpdate({ target: substances.id, set: remembered }),
    ]);
  else await write;
  if (prior)
    for (const id of entryPhotoIds({ photoId: prior.photoId, details: JSON.parse(prior.details) }))
      if (!entryPhotoIds(value).includes(id)) await deleteUnusedPhoto(userId, id);
  return parseEntry(data);
}
export function bucket() {
  return privatePhotos;
}
export function aiConfigured() {
  return Boolean(photoReviewProvider());
}
