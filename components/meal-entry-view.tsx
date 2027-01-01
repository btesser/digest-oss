"use client";
import { SaveRecipe } from "./save-recipe";
import { digestPath } from "@/lib/digest-path";
import { type JournalEntry, type Preferences } from "@/lib/journal";
import { MealBreakdownView, MealNutritionCards } from "@/components/meal-breakdown";
import {
  normalizedNutrient,
  nutrientDefinitions,
  nutrientAmountLabel,
  addAmounts,
  type Amount,
  type NutrientKey,
} from "@/lib/nutrients";
import { doseSummary } from "@/lib/dose";

const recorded = (v: boolean | null | undefined) =>
  v === true ? "Yes" : v === false ? "No" : "Not recorded";
export function MealEntryView({
  entry,
  preferences,
  linkedDoses = [],
}: {
  entry: JournalEntry;
  preferences: Preferences;
  linkedDoses?: JournalEntry[];
}) {
  const d = entry.details,
    m = d.meal;
  const nutrients = new Map<NutrientKey, { amount: Amount; components: Set<number>; estimated: boolean }>();
  for (const [index, c] of (m?.components || []).entries())
    for (const raw of c.micronutrients || []) {
      const n = normalizedNutrient(raw),
        old = nutrients.get(n.nutrient);
      nutrients.set(n.nutrient, {
        amount: addAmounts(old?.amount || null, n.amount),
        components: new Set([...(old?.components || []), index]),
        estimated:
          !!old?.estimated ||
          n.amount.low !== n.amount.high ||
          n.basis === "food_estimate" ||
          n.basis === "previous_meal",
      });
    }
  const triggers = [
    ...new Set(m?.components.flatMap((c) => c.ingredients.flatMap((i) => i.possible_triggers)) || []),
  ];
  const doses = [
    ...(d.supplements || []).map((s) => ({
      id: s.id,
      name: s.name,
      amount: doseSummary(s.doseRecord),
      status: s.change,
    })),
    ...linkedDoses
      .filter((e) => !(d.supplements || []).some((s) => s.id === (e.details.intakeId || e.id)))
      .map((e) => ({
        id: e.id,
        name: e.details.medication || e.title,
        amount: e.details.doseRecord
          ? doseSummary(e.details.doseRecord)
          : e.details.dose || "Amount not recorded",
        status: e.details.change || "Not recorded",
      })),
  ];
  return (
    <article className="meal-entry-view">
      {entry.photoId && (
        <div className="photo-preview saved-meal-photo">
          <img src={digestPath(`/api/photos/${entry.photoId}`)} alt={entry.title} />
        </div>
      )}
      <div className="saved-meal-heading">
        <span className="eyebrow">{d.mealType === "snack" ? "SNACK" : "MEAL"} · SAVED ENTRY</span>
        <h2>{entry.title}</h2>
        <time dateTime={entry.occurredAt}>
          {new Date(entry.occurredAt).toLocaleString("en-US", {
            timeZone: process.env.NEXT_PUBLIC_DIGEST_TIMEZONE || "UTC",
            month: "short",
            day: "numeric",
            year: "numeric",
            hour: "numeric",
            minute: "2-digit",
            timeZoneName: "short",
          })}
        </time>
      </div>
      {m && (
        <section aria-label="Meal nutrition">
          <h3>Nutrition</h3>
          <MealNutritionCards meal={m} />
        </section>
      )}
      {m && m.components.length > 0 && <SaveRecipe meal={m} title={entry.title} />}
      <section aria-label="Enzymes and supplements">
        <h3>Enzymes & supplements</h3>
        <dl className="entry-stat-grid">
          <div>
            <dt>{preferences.enzymeBrand} capsules</dt>
            <dd>{d.enzymeCount ?? "—"}</dd>
            <small>{d.enzymeConfirmed ? "Confirmed taken" : "Use not confirmed"}</small>
          </div>
          <div>
            <dt>FODzyme</dt>
            <dd>{recorded(d.fodzyme)}</dd>
          </div>
          <div>
            <dt>Lactaid</dt>
            <dd>{recorded(d.lactaid)}</dd>
          </div>
        </dl>
        {doses.length > 0 && (
          <ul className="saved-dose-list">
            {doses.map((s) => (
              <li key={s.id}>
                <strong>{s.name}</strong>
                <span>{s.amount}</span>
                <small>{s.status.replaceAll("_", " ")}</small>
              </li>
            ))}
          </ul>
        )}
      </section>
      {m ? (
        <>
          <MealBreakdownView
            meal={m}
            heading="Foods & ingredients"
            showNutrition={false}
            photoId={entry.photoId}
            labelPhotoIds={d.referencePhotoIds || []}
          />
          {m.portion_notes && <p className="meal-limit">{m.portion_notes}</p>}
        </>
      ) : (
        <section className="empty-meal-nutrition">
          <h3>Nutrition & ingredients</h3>
          <div className="macro-grid">
            {["kcal", "Protein", "Carbs", "Fat", "Fiber"].map((s) => (
              <div key={s}>
                <strong>—</strong>
                <small>{s}</small>
              </div>
            ))}
          </div>
          <p>Nutrition hasn’t been recorded for this meal. Tap Edit to add foods or interpret its photo.</p>
          {!!d.ingredients?.length && (
            <p className="meal-limit">Previously recorded: {d.ingredients.join(", ")}</p>
          )}
        </section>
      )}
      {nutrients.size > 0 && (
        <section>
          <h3>Other nutrients</h3>
          <dl className="entry-stat-grid nutrient-stat-grid">
            {[...nutrients].map(([key, n]) => (
              <div key={key}>
                <dt>{nutrientDefinitions[key].label}</dt>
                <dd>{nutrientAmountLabel(n.amount, nutrientDefinitions[key].unit)}</dd>
                <small>
                  {n.estimated ? "Includes estimates" : "Recorded values"}
                  {n.components.size < (m?.components.length || 0) ? " · Partial subtotal" : ""}
                </small>
              </div>
            ))}
          </dl>
          <small className="meal-limit">
            Food portions only; unknown nutrient amounts are excluded. Supplement nutrients are included in
            the journal’s daily totals.
          </small>
        </section>
      )}
      {triggers.length > 0 && (
        <section>
          <h3>Possible food exposures</h3>
          <div className="exposure-chips">
            {triggers.map((t) => (
              <span key={t}>{t}</span>
            ))}
          </div>
          <small className="meal-limit">
            Ingredient flags are possible exposures, not established symptom triggers.
          </small>
        </section>
      )}
      {!!d.referencePhotoIds?.length && (
        <section>
          <h3>Product & label photos</h3>
          <div className="reference-thumbs">
            {d.referencePhotoIds.map((id) => (
              <a href={digestPath(`/api/photos/${id}`)} target="_blank" rel="noreferrer" key={id}>
                <img src={digestPath(`/api/photos/${id}`)} alt="Saved product or nutrition label" />
              </a>
            ))}
          </div>
        </section>
      )}
      {entry.notes && (
        <section>
          <h3>Notes</h3>
          <p className="saved-entry-notes">{entry.notes}</p>
        </section>
      )}
      {entry.aiReview && (
        <details className="meal-assumptions">
          <summary>Photo interpretation & uncertainty</summary>
          <p>{entry.aiReview.summary}</p>
          <ul>
            {entry.aiReview.uncertainties.map((u, i) => (
              <li key={i}>{u}</li>
            ))}
          </ul>
        </details>
      )}
      {!!entry.conversation.length && (
        <details className="meal-assumptions">
          <summary>Logging conversation ({entry.conversation.length})</summary>
          {entry.conversation.map((m, i) => (
            <p key={i}>
              <strong>{m.role === "user" ? "You" : "AI"}: </strong>
              {m.content}
            </p>
          ))}
        </details>
      )}
    </article>
  );
}
