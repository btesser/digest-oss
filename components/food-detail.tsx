"use client";
import { Barcode } from "./barcode";
import { digestPath } from "@/lib/digest-path";

import { FoodPicture } from "@/components/food-picture";
import { createPortal } from "react-dom";
import { useEffect, useRef, useState } from "react";
import { ArrowLeft, Camera, ChevronRight, Edit3, Lock, Save, Sparkles, X } from "lucide-react";
import { type FoodProfile, foodUnits, foodComponent } from "@/lib/foods";
import { macroKeys, emptyMacros, type Estimate, type MealBreakdown } from "@/lib/meal";
import { type JournalEntry, type JournalInput } from "@/lib/journal";
import { clientApi } from "@/lib/client-api";
import { preparePhoto } from "@/lib/client-photo";
import { FoodPicker } from "@/components/food-picker";
import { nutrientDefinitions, nutrientAmountLabel, type Nutrient } from "@/lib/nutrients";
const source = (s: string) =>
  s === "label" ? "Label" : s === "user_confirmed" ? "Manual / confirmed" : "Estimate";
export function FoodDetail({
  id,
  onClose,
  onUse,
  onSaved,
  page = false,
}: {
  id: string;
  onClose?: () => void;
  onUse?: (food: FoodProfile) => void;
  onSaved?: () => void;
  page?: boolean;
}) {
  const [stack, setStack] = useState<string[]>([id]),
    [food, setFood] = useState<FoodProfile | null>(null),
    [editing, setEditing] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [picker, setPicker] = useState(false),
    [changed, setChanged] = useState(false),
    [pictureCatalog, setPictureCatalog] = useState<Record<string, FoodProfile>>({}),
    [microKey, setMicroKey] = useState<Nutrient["nutrient"]>("vitamin_d");
  const picture = useRef<HTMLInputElement>(null),
    label = useRef<HTMLInputElement>(null),
    panel = useRef<HTMLDivElement>(null);
  const current = stack[stack.length - 1];
  useEffect(() => {
    clientApi<{ foods: FoodProfile[] }>("/api/foods")
      .then((d) => setPictureCatalog(Object.fromEntries(d.foods.map((f) => [f.id, f]))))
      .catch(() => {});
  }, [current]);
  useEffect(() => {
    setFood(null);
    setEditing(false);
    setError("");
    setChanged(false);
    clientApi<{ food: FoodProfile }>(`/api/foods/${current}`)
      .then((d) => {
        setFood(d.food);
        if (d.food.kind === "generic" && Object.values(d.food.nutrition.macros).every((v) => v === null)) {
          setBusy(true);
          void interpret(d.food)
            .catch((e) => setError(e.message))
            .finally(() => setBusy(false));
        }
      })
      .catch((e) => setError(e.message));
  }, [current]);
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (e.key === "Tab" && !page) {
        const items = Array.from(
          panel.current?.querySelectorAll<HTMLElement>(
            "button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),a[href]",
          ) || [],
        ).filter((el) => el.offsetParent !== null);
        const first = items[0],
          last = items[items.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last?.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first?.focus();
        }
      }
      if (e.key === "Escape") {
        e.stopImmediatePropagation();
        e.preventDefault();
        if (!busy) {
          if (stack.length > 1) setStack((s) => s.slice(0, -1));
          else onClose?.();
        }
      }
    }
    document.addEventListener("keydown", key, true);
    panel.current?.focus();
    return () => document.removeEventListener("keydown", key, true);
  }, [busy, stack.length, onClose]);
  async function persist(next: FoodProfile) {
    const saved = await clientApi<{ food: FoodProfile }>("/api/foods", {
      method: "POST",
      body: JSON.stringify({ food: next, expectedUpdatedAt: next.updatedAt }),
    });
    setFood(saved.food);
    setChanged(true);
    onSaved?.();
    return saved.food;
  }
  async function save() {
    if (!food) return;
    setBusy(true);
    setError("");
    try {
      await persist(food);
      setEditing(false);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function upload(file: File, isLabel: boolean) {
    if (!food) return;
    setBusy(true);
    setError("");
    try {
      const img = await preparePhoto(file),
        form = new FormData();
      form.append("photo", img);
      const r = await clientApi<{ id: string }>("/api/photos", { method: "POST", body: form });
      if (isLabel) {
        await interpret(food, r.id);
      } else await persist({ ...food, photoId: r.id, productPhotoSource: undefined });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
      if (label.current) label.current.value = "";
      if (picture.current) picture.current.value = "";
    }
  }
  async function interpret(target: FoodProfile, labelId?: string) {
    const draftId = crypto.randomUUID();
    try {
      const entry: JournalInput = {
        id: draftId,
        kind: "meal",
        title: target.brand ? `${target.brand} ${target.name}` : target.name,
        occurredAt: new Date().toISOString(),
        photoId: labelId || null,
        notes: labelId
          ? `Food profile correction for ${target.name}, ${target.brand}. Interpret only this product label. Return ONE component with reference quantity equal to the printed serving, full legible ingredients and macros per that serving. This is not a meal eaten. Existing product data is superseded only by readable label values; preserve unknowns and flag illegible portions.`
          : `Estimate missing nutrition for ${target.name}, ${target.brand || "unbranded"}. Use ONE component per ${target.nutrition.per.amount?.value || 100} ${target.nutrition.per.unit || "g"}, with plausible ranges and recipe_estimate basis. Brand-specific label values are unknown unless supplied; do not invent a brand formula or label facts. This is a reference profile, not a meal eaten.`,
        details: { analysisStatus: "not_analyzed" },
        conversation: [],
      };
      const r = await clientApi<{ entry: JournalInput; review: NonNullable<JournalEntry["aiReview"]> }>(
        "/api/review",
        {
          method: "POST",
          body: JSON.stringify({
            attemptId: crypto.randomUUID(),
            entry,
            message: labelId
              ? "Read this label and correct the saved reference profile."
              : "Estimate this reference food profile.",
          }),
        },
      );
      const c = r.entry.details.meal?.components[0];
      if (!c) throw new Error("No food data could be interpreted. Try a clearer label or edit the fields.");
      const incoming = {
        per: c.quantity,
        macros: c.macros,
        micronutrients: c.micronutrients || [],
        basis: c.macro_basis,
      };
      const scaled = foodComponent(
        { ...target, nutrition: incoming },
        target.nutrition.per.amount?.value || 100,
        target.nutrition.per.unit || "g",
      );
      const nutrition = labelId
        ? incoming
        : {
            ...target.nutrition,
            macros: Object.fromEntries(
              macroKeys.map((k) => [k, target.nutrition.macros[k] ?? scaled.macros[k]]),
            ) as MealBreakdown["totals"],
            micronutrients: [
              ...target.nutrition.micronutrients,
              ...scaled.micronutrients.filter(
                (n) =>
                  !target.nutrition.micronutrients.some(
                    (old) => old.nutrient === n.nutrient && old.form === n.form,
                  ),
              ),
            ],
          };
      await persist({
        ...target,
        nutrition,
        ingredients: labelId
          ? c.ingredients
          : target.ingredients.length
            ? target.ingredients
            : c.ingredients,
        labelIngredients: labelId ? c.label_ingredients : target.labelIngredients,
        ingredientsComplete: labelId ? c.ingredients_complete : target.ingredientsComplete,
        labelPhotoIds: labelId
          ? [...new Set([...target.labelPhotoIds, labelId])].slice(-6)
          : target.labelPhotoIds,
        sourceNote: `${labelId ? "Nutrition label interpreted" : "Generic nutrition estimated"} by AI. ${r.review.uncertainties.join(" ")}`,
      });
      setEditing(false);
    } finally {
      await clientApi(`/api/drafts/${draftId}`, {
        method: "DELETE",
        body: JSON.stringify({ photoId: null }),
      }).catch(() => {});
    }
  }
  async function estimate() {
    if (!food) return;
    setBusy(true);
    setError("");
    try {
      await interpret(food);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const setMacro = (k: (typeof macroKeys)[number], value: string) => {
    if (!food) return;
    const n = value === "" ? null : Number(value);
    if (n !== null && (!Number.isFinite(n) || n < 0)) return;
    setFood({
      ...food,
      nutrition: {
        ...food.nutrition,
        macros: { ...food.nutrition.macros, [k]: n === null ? null : { value: n, low: n, high: n } },
        macro_sources: { ...food.nutrition.macro_sources, [k]: "user_confirmed" },
      },
    });
  };
  const manufacturer = food?.manufacturerReference;
  const catalogPhoto =
    food?.productPhotoSource?.photoId === food?.photoId ? food?.productPhotoSource : null;
  const content = (
    <div
      className={`food-detail ${page ? "food-page" : ""}`}
      ref={panel}
      tabIndex={-1}
      role={page ? undefined : "dialog"}
      aria-modal={page ? undefined : true}
      aria-label="Food ingredient details"
    >
      <header className="modal-header">
        <div>
          <button
            className="icon-btn"
            aria-label={stack.length > 1 ? "Back to parent ingredient" : "Back to journal"}
            onClick={() =>
              stack.length > 1
                ? setStack((s) => s.slice(0, -1))
                : onClose
                  ? onClose()
                  : window.location.assign(digestPath("/"))
            }
          >
            <ArrowLeft size={19} />
          </button>
          <span>{stack.length > 1 ? "Ingredient details" : "Food profile"}</span>
        </div>
        {onClose && (
          <button className="icon-btn" aria-label="Close food details" disabled={busy} onClick={onClose}>
            <X size={20} />
          </button>
        )}
      </header>
      {error && (
        <div role="alert" className="modal-error">
          {error}
        </div>
      )}
      {food ? (
        <>
          <div className="food-detail-body">
            <div className="food-hero">
              <FoodPicture food={food} />
              <div>
                <span className="eyebrow">{food.kind}</span>
                <h2>{food.alias?.name ?? food.name}</h2>
                {food.brand && <p>{food.brand}</p>}
                <span className="food-basis">{source(food.nutrition.basis)} reference</span>
              </div>
            </div>
            {manufacturer && (
              <details className="lab-source">
                <summary>Manufacturer nutrition</summary>
                <p>
                  {manufacturer.nutrition.per.amount?.value} {manufacturer.nutrition.per.unit} per reference
                  serving
                </p>
                <dl>
                  {macroKeys.map((key) => {
                    const amount = manufacturer.nutrition.macros[key];
                    return (
                      amount && (
                        <div key={key}>
                          <dt>
                            {key === "calories"
                              ? "Calories"
                              : key === "carbs_g"
                                ? "Carbohydrates"
                                : key[0].toUpperCase() + key.slice(1).replace("_g", "")}
                          </dt>
                          <dd>
                            {amount.value}
                            {key === "calories" ? " kcal" : " g"}
                          </dd>
                        </div>
                      )
                    );
                  })}
                  {manufacturer.nutrition.micronutrients.map((n) => (
                    <div key={n.nutrient}>
                      <dt>{nutrientDefinitions[n.nutrient].label}</dt>
                      <dd>{nutrientAmountLabel(n.amount, n.unit)}</dd>
                    </div>
                  ))}
                </dl>
                <a href={manufacturer.url} target="_blank" rel="noreferrer">
                  {manufacturer.source}
                </a>
              </details>
            )}
            {catalogPhoto && (
              <p className="product-photo-credit">
                Product photo by{" "}
                <a href={catalogPhoto.productUrl} target="_blank" rel="noreferrer">
                  {catalogPhoto.credit || "Open Food Facts contributors"}
                </a>
                {!catalogPhoto.credit && (
                  <>
                    {" "}
                    ·{" "}
                    <a
                      href="https://creativecommons.org/licenses/by-sa/3.0/"
                      target="_blank"
                      rel="noreferrer"
                    >
                      CC BY-SA 3.0
                    </a>
                  </>
                )}
              </p>
            )}
            <div className="food-actions">
              <button className="btn secondary" disabled={busy} onClick={() => setEditing(!editing)}>
                {editing ? <Lock size={15} /> : <Edit3 size={15} />}{" "}
                {editing ? "Lock fields" : "Edit fields"}
              </button>
              <button
                className="btn secondary"
                disabled={busy || food.labelPhotoIds.length >= 12}
                onClick={() => label.current?.click()}
              >
                <Camera size={15} /> Upload nutrition label
              </button>
              <button className="text-btn" disabled={busy} onClick={() => picture.current?.click()}>
                Change food picture
              </button>
              {(food.kind !== "branded" ||
                Object.values(food.nutrition.macros).some((v) => v === null)) && (
                <button className="text-btn" disabled={busy} onClick={estimate}>
                  <Sparkles size={15} /> Estimate missing values
                </button>
              )}
              <input
                ref={picture}
                hidden
                type="file"
                accept="image/*"
                onChange={(e) => {
                  if (e.target.files?.[0]) void upload(e.target.files[0], false);
                }}
              />
              <input
                ref={label}
                hidden
                type="file"
                accept="image/*"
                onChange={(e) => {
                  if (e.target.files?.[0]) void upload(e.target.files[0], true);
                }}
              />
            </div>
            {busy && <p role="status">Saving or interpreting the food reference…</p>}
            <p className="meal-limit">
              <Lock size={13} /> Fields are locked by default. Reference values are reusable; meal portions
              are recorded separately.
            </p>
            <fieldset className="food-fields" disabled={!editing || busy}>
              <div className="two-fields">
                <label>
                  Food name
                  <input
                    value={food.name}
                    maxLength={180}
                    onChange={(e) => setFood({ ...food, name: e.target.value })}
                  />
                </label>
                <label>
                  Brand / product
                  <input
                    value={food.brand}
                    maxLength={200}
                    onChange={(e) => setFood({ ...food, brand: e.target.value })}
                  />
                </label>
              </div>
              <label>
                Barcode · optional
                <input
                  aria-label="Product barcode"
                  inputMode="numeric"
                  placeholder="UPC or EAN"
                  maxLength={14}
                  value={food.barcode ?? ""}
                  onChange={(e) =>
                    setFood({ ...food, barcode: e.target.value.replace(/\D/g, "") || undefined })
                  }
                />
              </label>
              <Barcode onRead={(barcode) => setFood({ ...food, barcode })} />
              <div className="two-fields">
                <label>
                  Food type
                  <select
                    value={food.kind}
                    onChange={(e) => setFood({ ...food, kind: e.target.value as FoodProfile["kind"] })}
                  >
                    <option value="generic">Unbranded</option>
                    <option value="branded">Branded product</option>
                    <option value="recipe">Recipe / dish</option>
                  </select>
                </label>
                <label>
                  Reference amount
                  <input
                    type="number"
                    min="0.001"
                    step="any"
                    value={food.nutrition.per.amount?.value ?? ""}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      if (v > 0)
                        setFood({
                          ...food,
                          nutrition: {
                            ...food.nutrition,
                            per: {
                              ...food.nutrition.per,
                              amount: { value: v, low: v, high: v },
                              basis: "user_confirmed",
                            },
                          },
                        });
                    }}
                  />
                </label>
              </div>
              <label>
                Reference unit
                <select
                  value={food.nutrition.per.unit}
                  onChange={(e) =>
                    setFood({
                      ...food,
                      nutrition: {
                        ...food.nutrition,
                        per: { ...food.nutrition.per, unit: e.target.value, basis: "user_confirmed" },
                      },
                    })
                  }
                >
                  {[...new Set([...foodUnits, food.nutrition.per.unit])].map((u) => (
                    <option key={u} value={u}>
                      {u || "Unknown"}
                    </option>
                  ))}
                </select>
              </label>
              <div className="food-stat-grid">
                {macroKeys.map((k) => (
                  <label key={k}>
                    {
                      {
                        calories: "Calories",
                        protein_g: "Protein (g)",
                        carbs_g: "Carbs (g)",
                        fat_g: "Fat (g)",
                        fiber_g: "Fiber (g)",
                      }[k]
                    }
                    <input
                      aria-label={`Food ${k}`}
                      type="number"
                      min="0"
                      step="any"
                      value={food.nutrition.macros[k]?.value ?? ""}
                      placeholder="Unknown"
                      onChange={(e) => setMacro(k, e.target.value)}
                    />
                    <small>
                      {source(food.nutrition.macro_sources?.[k] || food.nutrition.basis)}
                      {food.nutrition.macros[k] &&
                      food.nutrition.macros[k]!.low !== food.nutrition.macros[k]!.high
                        ? ` · ${food.nutrition.macros[k]!.low}–${food.nutrition.macros[k]!.high}`
                        : ""}
                    </small>
                  </label>
                ))}
              </div>
              <h3>Vitamins & minerals per reference</h3>
              {food.nutrition.micronutrients.map((n, i) => (
                <div className="food-micro-field" key={`${n.nutrient}-${n.form}`}>
                  <label>
                    {nutrientDefinitions[n.nutrient].label}
                    {n.form !== "unspecified" ? ` · ${n.form.toUpperCase()}` : ""}
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={Number.isFinite(n.amount.value) ? n.amount.value : ""}
                      placeholder="Unknown"
                      onChange={(e) => {
                        const v = e.target.value === "" ? NaN : Number(e.target.value);
                        if (Number.isNaN(v) || v >= 0)
                          setFood({
                            ...food,
                            nutrition: {
                              ...food.nutrition,
                              micronutrients: food.nutrition.micronutrients.map((x, j) =>
                                j === i
                                  ? { ...x, amount: { value: v, low: v, high: v }, basis: "user_confirmed" }
                                  : x,
                              ),
                            },
                          });
                      }}
                    />
                  </label>
                  {editing ? (
                    <>
                      <label>
                        Unit
                        <select
                          value={n.unit}
                          onChange={(e) =>
                            setFood({
                              ...food,
                              nutrition: {
                                ...food.nutrition,
                                micronutrients: food.nutrition.micronutrients.map((v, j) =>
                                  j === i
                                    ? {
                                        ...v,
                                        unit: e.target.value as Nutrient["unit"],
                                        basis: "user_confirmed",
                                      }
                                    : v,
                                ),
                              },
                            })
                          }
                        >
                          {(n.nutrient === "vitamin_d" ? ["mcg", "IU", "mg", "g"] : ["g", "mg", "mcg"]).map(
                            (u) => (
                              <option key={u}>{u}</option>
                            ),
                          )}
                        </select>
                      </label>
                      {n.nutrient === "vitamin_d" && (
                        <label>
                          Form
                          <select
                            value={n.form}
                            onChange={(e) =>
                              setFood({
                                ...food,
                                nutrition: {
                                  ...food.nutrition,
                                  micronutrients: food.nutrition.micronutrients.map((v, j) =>
                                    j === i
                                      ? {
                                          ...v,
                                          form: e.target.value as Nutrient["form"],
                                          basis: "user_confirmed",
                                        }
                                      : v,
                                  ),
                                },
                              })
                            }
                          >
                            <option value="unspecified">Vitamin D</option>
                            <option value="d3">D3</option>
                            <option value="d2">D2</option>
                          </select>
                        </label>
                      )}
                    </>
                  ) : (
                    <span>
                      {n.unit} · {source(n.basis)}
                    </span>
                  )}
                  {editing && (
                    <button
                      className="text-btn delete-btn"
                      onClick={() =>
                        setFood({
                          ...food,
                          nutrition: {
                            ...food.nutrition,
                            micronutrients: food.nutrition.micronutrients.filter((_, j) => j !== i),
                          },
                        })
                      }
                    >
                      Remove
                    </button>
                  )}
                </div>
              ))}
              {editing && (
                <div className="two-fields">
                  <label>
                    Add nutrient
                    <select
                      value={microKey}
                      onChange={(e) => setMicroKey(e.target.value as typeof microKey)}
                    >
                      {Object.entries(nutrientDefinitions)
                        .filter(([k]) => !macroKeys.includes(k as (typeof macroKeys)[number]))
                        .map(([k, v]) => (
                          <option key={k} value={k}>
                            {v.label}
                          </option>
                        ))}
                    </select>
                  </label>
                  <button
                    className="btn secondary"
                    onClick={() => {
                      if (food.nutrition.micronutrients.some((n) => n.nutrient === microKey)) return;
                      setFood({
                        ...food,
                        nutrition: {
                          ...food.nutrition,
                          micronutrients: [
                            ...food.nutrition.micronutrients,
                            {
                              nutrient: microKey,
                              amount: { value: NaN, low: NaN, high: NaN },
                              unit: nutrientDefinitions[microKey].unit,
                              form: "unspecified",
                              basis: "user_confirmed",
                              notes: "Manually entered",
                            },
                          ],
                        },
                      });
                    }}
                  >
                    Add nutrient
                  </button>
                </div>
              )}
              <h3>Possible exposure tags</h3>
              <div className="food-exposure-tags">
                {[
                  ...new Set([
                    "lactose",
                    "onion",
                    "garlic",
                    "wheat",
                    "inulin",
                    "polyols",
                    "dairy",
                    "soy",
                    "nuts",
                    ...food.possibleTriggers,
                  ]),
                ].map((tag) => (
                  <label key={tag}>
                    <input
                      type="checkbox"
                      checked={food.possibleTriggers.includes(tag)}
                      onChange={(e) =>
                        setFood({
                          ...food,
                          possibleTriggers: e.target.checked
                            ? [...food.possibleTriggers, tag]
                            : food.possibleTriggers.filter((t) => t !== tag),
                        })
                      }
                    />
                    {tag}
                  </label>
                ))}
              </div>
              <small>Exposure tags are ingredients to compare over time, not proven symptom causes.</small>
            </fieldset>
            <div className="section-head">
              <h3>Ingredients</h3>
              <span className="food-basis">
                {food.ingredientsComplete ? "Supplied full list" : "Incomplete / estimated"}
              </span>
              {editing && (
                <button className="btn secondary" onClick={() => setPicker(true)}>
                  Add ingredient
                </button>
              )}
            </div>
            <div className="ingredient-cards">
              {food.ingredients.map((i, j) => (
                <div className="ingredient-card-wrap" key={`${i.foodId || i.name}-${j}`}>
                  <button
                    className="ingredient-card"
                    disabled={!i.foodId || editing || busy}
                    onClick={() => i.foodId && setStack((s) => [...s, i.foodId!])}
                  >
                    <FoodPicture
                      food={
                        pictureCatalog[i.foodId || ""] || {
                          photoId: null,
                          name: i.name,
                          brand: i.product || "",
                        }
                      }
                    />
                    <span>
                      <strong>{i.name}</strong>
                      <small>
                        {source(i.evidence)} ·{" "}
                        {i.quantity.amount
                          ? `${i.quantity.amount.value} ${i.quantity.unit}`
                          : "Amount unknown"}
                      </small>
                      {i.possible_triggers.length > 0 && (
                        <small>Exposure tags: {i.possible_triggers.join(", ")}</small>
                      )}
                    </span>
                    <ChevronRight size={17} />
                  </button>
                  {editing && (
                    <>
                      <div className="two-fields">
                        <label>
                          Ingredient amount
                          <input
                            type="number"
                            min="0"
                            step="any"
                            value={i.quantity.amount?.value ?? ""}
                            placeholder="Unknown"
                            onChange={(e) => {
                              const n = e.target.value === "" ? null : Number(e.target.value);
                              if (n !== null && (!Number.isFinite(n) || n < 0)) return;
                              setFood({
                                ...food,
                                ingredients: food.ingredients.map((v, idx) =>
                                  idx === j
                                    ? {
                                        ...v,
                                        quantity: {
                                          ...v.quantity,
                                          amount: n === null ? null : { value: n, low: n, high: n },
                                          basis: "user_confirmed",
                                        },
                                      }
                                    : v,
                                ),
                              });
                            }}
                          />
                        </label>
                        <label>
                          Ingredient unit
                          <select
                            value={i.quantity.unit}
                            onChange={(e) =>
                              setFood({
                                ...food,
                                ingredients: food.ingredients.map((v, idx) =>
                                  idx === j
                                    ? {
                                        ...v,
                                        quantity: {
                                          ...v.quantity,
                                          unit: e.target.value,
                                          basis: "user_confirmed",
                                        },
                                      }
                                    : v,
                                ),
                              })
                            }
                          >
                            {[...new Set([...foodUnits, i.quantity.unit])].map((u) => (
                              <option key={u} value={u}>
                                {u || "Unknown"}
                              </option>
                            ))}
                          </select>
                        </label>
                      </div>
                      <button
                        className="text-btn delete-btn"
                        onClick={() =>
                          setFood({
                            ...food,
                            ingredients: food.ingredients.filter((_, idx) => idx !== j),
                            ingredientsComplete: false,
                          })
                        }
                      >
                        Remove
                      </button>
                    </>
                  )}
                </div>
              ))}
            </div>
            {!food.ingredients.length && !food.labelIngredients && (
              <p className="muted">
                No ingredient list supplied. The product’s exact formulation is unknown.
              </p>
            )}
            {picker && (
              <FoodPicker
                exclude={[food.id]}
                onClose={() => setPicker(false)}
                onSelect={(child) => {
                  setFood({
                    ...food,
                    ingredients: [
                      ...food.ingredients,
                      {
                        name: child.name,
                        foodId: child.id,
                        product: child.brand || null,
                        part_of: food.name,
                        quantity: {
                          amount: null,
                          unit: "g",
                          basis: "user_confirmed",
                          notes: "Subingredient amount not supplied",
                        },
                        evidence: "user_confirmed",
                        confidence: "high",
                        possible_triggers: child.possibleTriggers,
                        notes: "Manually selected ingredient",
                      },
                    ],
                    ingredientsComplete: false,
                  });
                  setPicker(false);
                }}
              />
            )}
            {food.labelIngredients && (
              <details className="label-transcript" open={!food.ingredients.length || undefined}>
                <summary>Label ingredient transcript</summary>
                {editing ? (
                  <textarea
                    rows={4}
                    value={food.labelIngredients}
                    onChange={(e) =>
                      setFood({ ...food, labelIngredients: e.target.value, ingredientsComplete: false })
                    }
                  />
                ) : (
                  <p>{food.labelIngredients}</p>
                )}
              </details>
            )}
            {editing && (
              <label className="dose-check">
                <input
                  type="checkbox"
                  checked={food.ingredientsComplete}
                  onChange={(e) => setFood({ ...food, ingredientsComplete: e.target.checked })}
                />{" "}
                Complete ingredient list supplied
              </label>
            )}
            {food.labelPhotoIds.length > 0 && (
              <details>
                <summary>Stored label photos ({food.labelPhotoIds.length})</summary>
                <div className="food-label-gallery">
                  {food.labelPhotoIds.map((p) => (
                    <img key={p} src={digestPath(`/api/photos/${p}`)} alt="Stored nutrition label" />
                  ))}
                </div>
              </details>
            )}
            <p className="meal-limit">{food.sourceNote}</p>
            {changed && (
              <p className="info-box">
                Profile updated. Past meals keep their recorded estimates until you explicitly use the
                corrected profile.
              </p>
            )}
          </div>
          <footer className="modal-footer">
            <a href={digestPath(`/foods/${food.id}`)} target="_blank" rel="noreferrer">
              Open food page
            </a>
            <div>
              {editing && (
                <button className="btn primary" disabled={busy} onClick={save}>
                  <Save size={16} /> Save profile
                </button>
              )}
              {onUse && !editing && stack.length === 1 && (
                <button className="btn primary" disabled={busy} onClick={() => onUse(food)}>
                  Use profile in this meal
                </button>
              )}
            </div>
          </footer>
        </>
      ) : (
        <div className="empty">
          <p>{error ? "Food unavailable" : "Opening ingredient…"}</p>
        </div>
      )}
    </div>
  );
  return page
    ? content
    : createPortal(
        <div
          className="food-overlay"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget && !busy) onClose?.();
          }}
        >
          {content}
        </div>,
        document.body,
      );
}
