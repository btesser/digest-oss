"use client";
import { FoodPicture } from "@/components/food-picture";
import { useEffect, useState } from "react";
import { ChevronRight, Edit3, Lock, Plus, Trash2 } from "lucide-react";
import { type Estimate, type MealBreakdown, normalizeMeal, macroKeys } from "@/lib/meal";
import {
  type FoodProfile,
  foodComponent,
  foodUnits,
  resizeComponent,
  portionRatio,
  recalculateIngredients,
} from "@/lib/foods";
import { clientApi } from "@/lib/client-api";
import { FoodDetail } from "@/components/food-detail";
import { FoodPicker } from "@/components/food-picker";
const number = (n: number) => Math.round(n * 10) / 10;
const amount = (v: Estimate | null, unit = "") =>
  v
    ? `${number(v.value)} ${unit}${v.low !== v.high ? ` (${number(v.low)}–${number(v.high)})` : ""}`
    : "Amount unknown";
const source = (s: string) =>
  s === "label"
    ? "Label"
    : s === "user_confirmed"
      ? "Confirmed"
      : s === "previous_meal"
        ? "Saved estimate"
        : "Estimated";
export function MealNutritionCards({ meal: shown }: { meal: MealBreakdown }) {
  return (
    <>
      <div className="macro-grid">
        {(
          [
            ["calories", "kcal"],
            ["protein_g", "Protein"],
            ["carbs_g", "Carbs"],
            ["fat_g", "Fat"],
            ["fiber_g", "Fiber"],
          ] as const
        ).map(([k, label]) => (
          <div key={k}>
            <strong>
              {shown.totals[k] ? `${number(shown.totals[k]!.value)}${k === "calories" ? "" : "g"}` : "—"}
            </strong>
            <small>{label}</small>
            <span>
              {shown.totals[k] && shown.totals[k]!.low !== shown.totals[k]!.high
                ? `${number(shown.totals[k]!.low)}–${number(shown.totals[k]!.high)}`
                : ""}
            </span>
          </div>
        ))}
      </div>
      <small className="meal-limit">
        {shown.totals_complete
          ? "Whole portions counted once. Ingredient details are not added a second time."
          : "Partial nutrition: unknown amounts are excluded, not treated as zero."}
      </small>
    </>
  );
}
export function MealBreakdownView({
  meal,
  heading = "Meal details",
  onChange,
  photoId = null,
  labelPhotoIds = [],
  disabled = false,
  showNutrition = true,
}: {
  meal: MealBreakdown;
  heading?: string;
  onChange?: (v: MealBreakdown) => void;
  photoId?: string | null;
  labelPhotoIds?: string[];
  disabled?: boolean;
  showNutrition?: boolean;
}) {
  const [editing, setEditing] = useState(false),
    [picker, setPicker] = useState<number | "component" | null>(null),
    [open, setOpen] = useState<{ id: string; component: number; ingredient?: number } | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [resolved, setResolved] = useState<MealBreakdown | null>(null),
    [pictures, setPictures] = useState<Record<string, FoodProfile>>({});
  const shown = resolved || meal;
  useEffect(() => {
    setResolved(null);
  }, [meal]);
  useEffect(() => {
    if (meal.components.length)
      clientApi<{ foods: FoodProfile[] }>("/api/foods")
        .then((d) => setPictures(Object.fromEntries(d.foods.map((f) => [f.id, f]))))
        .catch(() => {});
  }, [meal.components.length]);
  const change = (m: MealBreakdown) => {
    setResolved(null);
    onChange?.(normalizeMeal(m));
  };
  async function detail(component: number, ingredient?: number) {
    setBusy(true);
    setError("");
    try {
      const r = await clientApi<{ meal: MealBreakdown }>("/api/foods/resolve", {
        method: "POST",
        body: JSON.stringify({ meal: shown, photoId, labelPhotoIds }),
      });
      setResolved(r.meal);
      onChange?.(r.meal);
      const catalog = await clientApi<{ foods: FoodProfile[] }>("/api/foods");
      setPictures(Object.fromEntries(catalog.foods.map((f) => [f.id, f])));
      const c = r.meal.components[component];
      const id = ingredient === undefined ? c.foodId : c.ingredients[ingredient]?.foodId;
      if (id) setOpen({ id, component, ingredient });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function useProfile(food: FoodProfile) {
    if (!open) return;
    const components = [...shown.components],
      c = components[open.component];
    if (open.ingredient === undefined) {
      components[open.component] = foodComponent(
        food,
        c.quantity.amount?.value || food.nutrition.per.amount?.value || 1,
        c.quantity.unit || food.nutrition.per.unit,
      );
    } else {
      const ingredients = [...c.ingredients],
        i = ingredients[open.ingredient];
      ingredients[open.ingredient] = {
        ...i,
        name: food.name,
        foodId: food.id,
        product: food.brand || null,
        nutrition: food.nutrition,
        possible_triggers: food.possibleTriggers,
        notes:
          "Saved profile applied; whole-dish nutrition recalculated where ingredient portions are known.",
      };
      components[open.component] = recalculateIngredients({ ...c, ingredients });
    }
    change({ ...shown, components });
    setOpen(null);
  }
  return (
    <section className="meal-breakdown">
      <div className="section-head">
        <h3>{heading}</h3>
        {onChange && (
          <button className="text-btn" disabled={disabled} onClick={() => setEditing(!editing)}>
            {editing ? <Lock size={14} /> : <Edit3 size={14} />} {editing ? "Lock portions" : "Edit meal"}
          </button>
        )}
      </div>
      <div className="meal-state-row">
        <span className="meal-status">
          {shown.consumption === "planned"
            ? "Before eating"
            : shown.consumption === "confirmed"
              ? "Eaten"
              : shown.consumption === "partial"
                ? "Partial intake"
                : "Intake unknown"}
        </span>
        {editing && onChange && (
          <label>
            Intake
            <select
              disabled={disabled}
              value={shown.consumption}
              onChange={(e) =>
                change({ ...shown, consumption: e.target.value as MealBreakdown["consumption"] })
              }
            >
              <option value="planned">Before eating</option>
              <option value="confirmed">Ate these portions</option>
              <option value="partial">Ate part; portions adjusted</option>
              <option value="unknown">Unknown</option>
            </select>
          </label>
        )}
      </div>
      {showNutrition && <MealNutritionCards meal={shown} />}
      <div className="meal-food-cards">
        {shown.components.map((c, index) => (
          <article className="meal-food-card" key={`${c.foodId || c.name}-${index}`}>
            <button
              className="food-component-link"
              disabled={busy || disabled}
              onClick={() => detail(index)}
            >
              <FoodPicture
                food={
                  pictures[c.foodId || ""] || {
                    name: c.name,
                    brand: c.product || "",
                    photoId: shown.components.length === 1 ? photoId : null,
                  }
                }
              />
              <span>
                <strong>{c.name}</strong>
                {c.product && <small>{c.product}</small>}
                <small>
                  {source(c.macro_basis)} · {amount(c.quantity.amount, c.quantity.unit)}
                </small>
              </span>
              <ChevronRight size={18} />
            </button>
            {onChange && (
              <fieldset className="meal-portion-fields" disabled={!editing || disabled}>
                <label>
                  Portion
                  <input
                    aria-label={`${c.name} portion`}
                    min="0"
                    max="100000"
                    step="any"
                    type="number"
                    value={c.quantity.amount?.value ?? ""}
                    placeholder="Unknown"
                    onChange={(e) => {
                      const n = Number(e.target.value);
                      if (n >= 0)
                        change({
                          ...shown,
                          components: shown.components.map((x, i) =>
                            i === index ? resizeComponent(x, n, x.quantity.unit) : x,
                          ),
                        });
                    }}
                  />
                </label>
                <label>
                  Unit
                  <select
                    aria-label={`${c.name} unit`}
                    value={c.quantity.unit}
                    onChange={(e) =>
                      change({
                        ...shown,
                        components: shown.components.map((x, i) =>
                          i === index
                            ? resizeComponent(x, x.quantity.amount?.value || 1, e.target.value)
                            : x,
                        ),
                      })
                    }
                  >
                    {[...new Set([...foodUnits, c.quantity.unit])].map((u) => (
                      <option key={u} value={u}>
                        {u || "Unknown"}
                      </option>
                    ))}
                  </select>
                </label>
                {editing && (
                  <button
                    className="icon-btn delete-btn"
                    aria-label={`Remove ${c.name}`}
                    onClick={() =>
                      change({ ...shown, components: shown.components.filter((_, i) => i !== index) })
                    }
                  >
                    <Trash2 size={16} />
                  </button>
                )}
              </fieldset>
            )}
            <div className="ingredient-cards">
              {c.ingredients.map((i, j) => {
                const parent = c.ingredients.some(
                  (x) => x.name.toLowerCase() === (i.part_of || "").toLowerCase(),
                );
                if (parent) return null;
                return (
                  <div key={`${i.name}-${j}`}>
                    <button
                      className="ingredient-card"
                      disabled={busy || disabled}
                      onClick={() => detail(index, j)}
                    >
                      <FoodPicture
                        food={
                          pictures[i.foodId || ""] || {
                            name: i.name,
                            brand: i.product || "",
                            photoId: null,
                          }
                        }
                      />
                      <span>
                        <strong>{i.name}</strong>
                        <small>
                          {source(i.evidence)} · {amount(i.quantity.amount, i.quantity.unit)}
                        </small>
                        {i.possible_triggers.length > 0 && <small>{i.possible_triggers.join(" · ")}</small>}
                      </span>
                      <ChevronRight size={16} />
                    </button>
                    {editing && (
                      <fieldset className="meal-portion-fields" disabled={disabled}>
                        <label>
                          {i.name} amount
                          <input
                            aria-label={`${i.name} amount`}
                            type="number"
                            min="0"
                            step="any"
                            value={i.quantity.amount?.value ?? ""}
                            placeholder="Unknown"
                            onChange={(e) => {
                              const n = e.target.value === "" ? null : Number(e.target.value);
                              if (n !== null && (!Number.isFinite(n) || n < 0)) return;
                              const ingredients = c.ingredients.map((x, idx) =>
                                idx === j
                                  ? {
                                      ...x,
                                      quantity: {
                                        ...x.quantity,
                                        amount: n === null ? null : { value: n, low: n, high: n },
                                        basis: "user_confirmed" as const,
                                      },
                                    }
                                  : x,
                              );
                              change({
                                ...shown,
                                components: shown.components.map((x, idx) =>
                                  idx === index ? recalculateIngredients({ ...c, ingredients }) : x,
                                ),
                              });
                            }}
                          />
                        </label>
                        <label>
                          Unit
                          <select
                            value={i.quantity.unit}
                            onChange={(e) => {
                              const ingredients = c.ingredients.map((x, idx) =>
                                idx === j
                                  ? {
                                      ...x,
                                      quantity: {
                                        ...x.quantity,
                                        unit: e.target.value,
                                        basis: "user_confirmed" as const,
                                      },
                                    }
                                  : x,
                              );
                              change({
                                ...shown,
                                components: shown.components.map((x, idx) =>
                                  idx === index ? recalculateIngredients({ ...c, ingredients }) : x,
                                ),
                              });
                            }}
                          >
                            {[...new Set([...foodUnits, i.quantity.unit])].map((u) => (
                              <option key={u} value={u}>
                                {u || "Unknown"}
                              </option>
                            ))}
                          </select>
                        </label>
                        <button
                          className="icon-btn delete-btn"
                          aria-label={`Remove ingredient ${i.name}`}
                          onClick={() =>
                            change({
                              ...shown,
                              components: shown.components.map((x, idx) =>
                                idx === index
                                  ? recalculateIngredients({
                                      ...c,
                                      ingredients: c.ingredients.filter((_, idx) => idx !== j),
                                    })
                                  : x,
                              ),
                            })
                          }
                        >
                          <Trash2 size={15} />
                        </button>
                      </fieldset>
                    )}
                  </div>
                );
              })}
            </div>
            {!c.ingredients.length && (
              <small className="meal-limit">
                Ingredient list not supplied. Open the food to add or scan its label.
              </small>
            )}
            {editing && (
              <button className="text-btn" disabled={disabled} onClick={() => setPicker(index)}>
                <Plus size={14} /> Select ingredient
              </button>
            )}
          </article>
        ))}
      </div>
      {onChange && (
        <button
          className="btn secondary"
          disabled={disabled || shown.components.length >= 12}
          onClick={() => setPicker("component")}
        >
          <Plus size={16} /> Add food from library
        </button>
      )}
      {picker !== null && (
        <FoodPicker
          onClose={() => setPicker(null)}
          onSelect={(food) => {
            if (picker === "component")
              change({ ...shown, components: [...shown.components, foodComponent(food)] });
            else
              change({
                ...shown,
                components: shown.components.map((c, i) =>
                  i === picker
                    ? recalculateIngredients({
                        ...c,
                        ingredients: [
                          ...c.ingredients,
                          {
                            name: food.name,
                            foodId: food.id,
                            product: food.brand || null,
                            nutrition: food.nutrition,
                            part_of: null,
                            quantity: {
                              amount: null,
                              unit: food.nutrition.per.unit,
                              basis: "user_confirmed",
                              notes: "Select its amount or reinterpret the meal.",
                            },
                            evidence: "user_confirmed",
                            confidence: "high",
                            possible_triggers: food.possibleTriggers,
                            notes: "Manually selected",
                          },
                        ],
                        ingredients_complete: false,
                      })
                    : c,
                ),
              });
            setPicker(null);
          }}
        />
      )}
      {error && (
        <p className="modal-error" role="alert">
          {error}
        </p>
      )}
      {shown.assumptions.length > 0 && (
        <details className="meal-assumptions">
          <summary>Estimates & missing details ({shown.assumptions.length})</summary>
          <ul>
            {shown.assumptions.map((s, i) => (
              <li key={i}>{s}</li>
            ))}
          </ul>
        </details>
      )}
      {open && (
        <FoodDetail id={open.id} onClose={() => setOpen(null)} onUse={onChange ? useProfile : undefined} />
      )}
    </section>
  );
}
