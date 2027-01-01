import {
  CodexPhotoReviewError,
  photoReviewProvider,
  requestCodexPhotoReview,
} from "@/lib/codex-photo-review";
import { sqlite } from "@/db/sqlite.mts";
import { getDb } from "@/db";
import { aiAttempts, aiSessions, entries, photos, preferences } from "@/db/schema";
import { and, eq } from "drizzle-orm";
import { entryInput, preferencesInput, defaultPreferences } from "@/lib/journal";
import { bucket, fail, guardOrigin, HttpError, json, owner, entryTimeOrder } from "@/lib/server";
import { z } from "zod/v3";

import { applyInterpretation } from "@/lib/interpretation";
import { listFoods } from "@/lib/food-server";
import { reviewOutput, reviewSchema as schema, reviewInstructions as instructions } from "@/lib/review";
import { normalizeMeal } from "@/lib/meal";
import { entryPhotoIds } from "@/lib/server";

export async function POST(request: Request) {
  let attemptId: string | null = null,
    userId: string | null = null;
  try {
    guardOrigin(request);
    userId = await owner();
    const provider = photoReviewProvider();
    if (!provider)
      return json(
        { error: "Photo review is unavailable. You can still save your entry.", code: "ai_setup_required" },
        503,
      );
    const a = z
      .object({
        attemptId: z.string().uuid(),
        entry: entryInput,
        message: z.string().max(3000).default(""),
      })
      .parse(await request.json());
    const db = getDb();
    const prior = await db.select().from(aiAttempts).where(eq(aiAttempts.id, a.attemptId)).get();
    if (prior) {
      if (prior.userId !== userId) throw new HttpError(404, "Review not found.");
      if (prior.status === "completed" && prior.result) return json(JSON.parse(prior.result));
      throw new HttpError(
        409,
        "That review was already submitted. Refresh the entry before starting another request.",
      );
    }
    const entry = await db.select().from(entries).where(eq(entries.id, a.entry.id)).get();
    if (entry && entry.userId !== userId) throw new HttpError(404, "Entry not found.");
    const photoRows = [];
    for (const photoId of entryPhotoIds(a.entry)) {
      const photo = await db
        .select()
        .from(photos)
        .where(and(eq(photos.id, photoId), eq(photos.userId, userId)))
        .get();
      if (!photo) throw new HttpError(404, "Photo not found.");
      photoRows.push(photo);
    }
    const session = await db.select().from(aiSessions).where(eq(aiSessions.entryId, a.entry.id)).get();
    if (session && session.userId !== userId) throw new HttpError(404, "Entry not found.");
    const prefRow = await db.select().from(preferences).where(eq(preferences.userId, userId)).get();
    const pref = prefRow ? preferencesInput.parse(JSON.parse(prefRow.value)) : defaultPreferences;
    const month = new Intl.DateTimeFormat("en-CA", {
      timeZone: process.env.NEXT_PUBLIC_DIGEST_TIMEZONE || "UTC",
      year: "numeric",
      month: "2-digit",
    }).format(new Date());
    // Reserve 40 cents per submitted request, including failures that might have
    // reached the provider.
    const maxCents = Math.min(2000, Math.max(0, Math.floor(pref.monthlyBudget * 100)));
    const reservation =
      provider === "codex_cli"
        ? { reserved_cents: 0 }
        : (sqlite()
            .prepare(
              "INSERT INTO ai_budgets(id,user_id,month,reserved_cents) SELECT ?,?,?,40 WHERE 40 <= ? ON CONFLICT(id) DO UPDATE SET reserved_cents=reserved_cents+40 WHERE reserved_cents+40 <= ? RETURNING reserved_cents",
            )
            .get(`${userId}|${month}`, userId, month, maxCents, maxCents) as
            { reserved_cents: number } | undefined);
    if (!reservation)
      throw new HttpError(429, "Your monthly AI allowance has been reached. Logging remains available.");
    attemptId = a.attemptId;
    await db
      .insert(aiAttempts)
      .values({
        id: attemptId,
        userId,
        entryId: a.entry.id,
        status: "pending",
        createdAt: new Date().toISOString(),
      });
    const history: { role: "user" | "assistant"; content: string }[] = session
      ? JSON.parse(session.conversation)
      : entry
        ? JSON.parse(entry.conversation)
        : [];
    const userText =
      a.message.trim() ||
      "Review this entry and photo, suggest what is visible, and flag meaningful uncertainty.";
    const remembered =
      a.entry.kind === "meal"
        ? await db
            .select()
            .from(entries)
            .where(and(eq(entries.userId, userId), eq(entries.kind, "meal")))
            .orderBy(...entryTimeOrder)
            .limit(12)
        : [];
    if (
      a.entry.kind === "meal" &&
      a.entry.details.reusedMealId &&
      !remembered.some((e) => e.id === a.entry.details.reusedMealId)
    ) {
      const reused = await db
        .select()
        .from(entries)
        .where(
          and(
            eq(entries.id, a.entry.details.reusedMealId),
            eq(entries.userId, userId),
            eq(entries.kind, "meal"),
          ),
        )
        .get();
      if (reused) remembered.unshift(reused);
    }
    const previousMeals = remembered
      .sort(
        (aRow, bRow) =>
          Number(bRow.id === a.entry.details.reusedMealId) -
          Number(aRow.id === a.entry.details.reusedMealId),
      )
      .filter((e) => e.id !== a.entry.id)
      .map((e) => ({
        id: e.id,
        title: e.title,
        details: JSON.parse(e.details),
        savedAIReview: e.aiReview ? JSON.parse(e.aiReview) : null,
      }))
      .filter((e) => e.details.meal || e.savedAIReview?.suggestions?.meal)
      .slice(0, 6);
    const priorReview = session
      ? JSON.parse(session.review)
      : entry?.aiReview
        ? JSON.parse(entry.aiReview)
        : null;
    // Keep the complete working meal; never truncate JSON in the middle of an ingredient.
    const foodLibrary =
      a.entry.kind === "meal"
        ? (await listFoods(userId))
            .filter((f) =>
              [f.name, f.brand].some(
                (n) =>
                  n &&
                  `${a.entry.title} ${a.entry.notes} ${a.message} ${JSON.stringify(a.entry.details.meal || {})}`
                    .toLowerCase()
                    .includes(n.toLowerCase()),
              ),
            )
            .slice(0, 10)
            .map((f) => ({
              id: f.id,
              name: f.name,
              brand: f.brand,
              kind: f.kind,
              nutrition: f.nutrition,
              labelIngredients: f.labelIngredients,
              ingredients: f.ingredients.map((i) => ({
                name: i.name,
                foodId: i.foodId,
                part_of: i.part_of,
              })),
              ingredientsComplete: f.ingredientsComplete,
            }))
            .filter((f, i, a) => JSON.stringify(a.slice(0, i + 1)).length < 14000)
        : [];
    const context = JSON.stringify({
      foodLibrary,
      kind: a.entry.kind,
      title: a.entry.title,
      details: a.entry.details,
      notes: a.entry.notes.slice(0, 2500),
      enzymeBrand: pref.enzymeBrand,
      enzymeStrength: pref.enzymeStrength,
      priorReview,
      previousMeals: previousMeals.filter(
        (_, i) => JSON.stringify(previousMeals.slice(0, i + 1)).length < 18000,
      ),
    });
    if (context.length > 70000)
      throw new HttpError(
        400,
        "This meal is too large for a live review. Please shorten the notes or ingredient list.",
      );
    const content: Record<string, unknown>[] = [
      { type: "input_text", text: `Recorded context: ${context}\nUser: ${userText}` },
    ];
    for (let i = 0; i < photoRows.length; i++) {
      const photo = photoRows[i];
      const object = await bucket().get(photo.objectKey);
      if (!object) throw new HttpError(404, "Photo not found.");
      const bytes = new Uint8Array(await object.arrayBuffer());
      let raw = "";
      for (let j = 0; j < bytes.length; j += 8192)
        raw += String.fromCharCode(...bytes.subarray(j, j + 8192));
      content.push(
        { type: "input_text", text: i === 0 ? "Main entry photo" : "Additional meal/product/label photo" },
        { type: "input_image", image_url: `data:${photo.contentType};base64,${btoa(raw)}`, detail: "high" },
      );
    }
    const input = [
      ...history.slice(-6).map((m) => ({ role: m.role, content: m.content.slice(0, 1500) })),
      { role: "user", content },
    ];
    let outputValue: unknown;
    let usage: { input_tokens: number; output_tokens: number } | undefined;
    if (provider === "codex_cli") {
      outputValue = await requestCodexPhotoReview({ instructions, schema, input });
    } else {
      const response = await fetch("https://api.openai.com/v1/responses", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: "gpt-5.4",
          instructions,
          input,
          store: false,
          max_output_tokens: 16000,
          reasoning: { effort: "medium" },
          text: { format: { type: "json_schema", name: "journal_review", strict: true, schema } },
        }),
        signal: AbortSignal.timeout(110000),
      });
      if (!response.ok) {
        throw new HttpError(
          response.status === 429 ? 429 : 502,
          response.status === 429
            ? "The AI service is temporarily rate-limited or out of quota. Your entry is safe; try again later."
            : "AI review could not complete. Your entry is still open; check the connection before retrying.",
        );
      }
      const body = (await response.json()) as {
        usage?: { input_tokens: number; output_tokens: number };
        status?: string;
        output?: { content?: { type: string; text?: string; refusal?: string }[] }[];
      };
      if (body.status !== "completed")
        throw new HttpError(
          502,
          "This detailed review exceeded its response limit. No suggestions were applied. Try reviewing one product label at a time.",
        );
      const text = body.output
        ?.flatMap((o) => o.content || [])
        .filter((c) => c.type === "output_text")
        .map((c) => c.text || "")
        .join("");
      if (!text)
        throw new HttpError(
          422,
          "The AI couldn’t interpret this entry. Try another photo or log your observations manually.",
        );
      outputValue = JSON.parse(text);
      usage = body.usage;
    }
    const output = reviewOutput.parse(outputValue);
    if (output.meal) output.meal = normalizeMeal(output.meal);
    const allowedMemory = new Set(previousMeals.map((e) => e.id));
    if (output.meal)
      output.meal.memory_entry_ids = output.meal.memory_entry_ids.filter((id) => allowedMemory.has(id));
    const reviewedAt = new Date().toISOString();
    const { reply, ...suggestions } = output;
    const review = {
      source: "api" as const,
      summary: reply,
      suggestions,
      uncertainties: output.uncertainties,
      reviewedAt,
      model: provider === "codex_cli" ? "Codex CLI" : "gpt-5.4",
      reasoning: provider === "codex_cli" ? "low" : "medium",
    };
    const conversation = [
      ...history,
      { role: "user" as const, content: userText },
      { role: "assistant" as const, content: reply },
    ].slice(-40);
    await db
      .insert(aiSessions)
      .values({
        entryId: a.entry.id,
        userId,
        conversation: JSON.stringify(conversation),
        review: JSON.stringify(review),
        updatedAt: reviewedAt,
      })
      .onConflictDoUpdate({
        target: aiSessions.entryId,
        set: {
          conversation: JSON.stringify(conversation),
          review: JSON.stringify(review),
          updatedAt: reviewedAt,
        },
      });
    // Reconcile the successful request to an estimated token cost.
    // Failed or unmetered requests retain their full reservation conservatively.
    let reservedCents = reservation.reserved_cents;
    if (usage && Number.isFinite(usage.input_tokens) && Number.isFinite(usage.output_tokens)) {
      const chargedCents = Math.max(
        1,
        Math.ceil((usage.input_tokens * 2.5 + usage.output_tokens * 15) / 10000),
      );
      const refund = Math.max(0, 40 - chargedCents);
      if (refund) {
        const budget = sqlite()
          .prepare(
            "UPDATE ai_budgets SET reserved_cents=MAX(0,reserved_cents-?) WHERE id=? RETURNING reserved_cents",
          )
          .get(refund, `${userId}|${month}`) as { reserved_cents: number } | undefined;
        reservedCents = budget?.reserved_cents ?? reservedCents;
      }
    }
    const result = {
      review,
      entry: applyInterpretation({ ...a.entry, conversation }, review),
      conversation,
      allowance: { reservedCents, maxCents },
    };
    await db
      .update(aiAttempts)
      .set({ status: "completed", result: JSON.stringify(result) })
      .where(eq(aiAttempts.id, attemptId));
    return json(result);
  } catch (e) {
    if (attemptId && userId) {
      try {
        await getDb()
          .update(aiAttempts)
          .set({ status: "failed" })
          .where(and(eq(aiAttempts.id, attemptId), eq(aiAttempts.userId, userId)));
      } catch {}
    }
    if (e instanceof CodexPhotoReviewError) return json({ error: e.message }, e.status);
    if (e instanceof Error && e.name === "TimeoutError")
      return json(
        {
          error:
            "The AI review timed out. Your entry remains open. A submitted request may still count toward your allowance.",
        },
        504,
      );
    return fail(e);
  }
}
