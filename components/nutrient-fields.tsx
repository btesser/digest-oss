"use client";
import { nutrientDefinitions, nutrientKeys, type NutrientProfile, type Nutrient } from "@/lib/nutrients";
export function NutrientFields({
  value,
  onChange,
  unitName,
}: {
  value: NutrientProfile | undefined;
  onChange: (v: NutrientProfile) => void;
  unitName: string;
}) {
  const items = value?.nutrients || [];
  const update = (nutrients: Nutrient[]) =>
    onChange({ unitName: value?.unitName || unitName, nutrients, derivedFromDose: false });
  return (
    <details className="nutrient-editor">
      <summary>Product nutrients {items.length ? `(${items.length})` : "· optional"}</summary>
      <p>
        Amounts per one {value?.unitName || unitName}. Use the label’s nutrient amount, including all
        vitamins in a multivitamin. Unknown amounts stay blank.
      </p>
      <label>
        Nutrients measured per
        <input
          value={value?.unitName || unitName}
          maxLength={60}
          onChange={(e) => onChange({ unitName: e.target.value, nutrients: items, derivedFromDose: false })}
        />
      </label>
      {items.map((n, i) => (
        <div className="nutrient-edit-row" key={i}>
          <label>
            Nutrient
            <select
              value={n.nutrient}
              onChange={(e) => {
                const k = e.target.value as Nutrient["nutrient"];
                update(
                  items.map((v, j) =>
                    j === i
                      ? { ...v, nutrient: k, unit: nutrientDefinitions[k].unit, form: "unspecified" }
                      : v,
                  ),
                );
              }}
            >
              {nutrientKeys.map((k) => (
                <option value={k} key={k}>
                  {nutrientDefinitions[k].label}
                </option>
              ))}
            </select>
          </label>
          <div className="two-fields">
            <label>
              Amount
              <input
                type="number"
                min="0"
                step="any"
                value={Number.isFinite(n.amount.value) ? n.amount.value : ""}
                onChange={(e) => {
                  const v = e.target.value === "" ? NaN : Number(e.target.value);
                  if (Number.isNaN(v) || (Number.isFinite(v) && v >= 0))
                    update(
                      items.map((x, j) => (j === i ? { ...x, amount: { value: v, low: v, high: v } } : x)),
                    );
                }}
              />
            </label>
            <label>
              Unit
              <select
                value={n.unit}
                onChange={(e) =>
                  update(
                    items.map((x, j) => (j === i ? { ...x, unit: e.target.value as Nutrient["unit"] } : x)),
                  )
                }
              >
                {(n.nutrient === "calories"
                  ? ["kcal"]
                  : n.nutrient === "vitamin_d"
                    ? ["mcg", "IU", "mg", "g"]
                    : ["g", "mg", "mcg"]
                ).map((u) => (
                  <option key={u}>{u}</option>
                ))}
              </select>
            </label>
          </div>
          {n.nutrient === "vitamin_d" && (
            <label>
              Vitamin D form
              <select
                value={n.form}
                onChange={(e) =>
                  update(
                    items.map((x, j) => (j === i ? { ...x, form: e.target.value as Nutrient["form"] } : x)),
                  )
                }
              >
                <option value="unspecified">Unspecified / total vitamin D</option>
                <option value="d3">D3 (cholecalciferol)</option>
                <option value="d2">D2 (ergocalciferol)</option>
              </select>
            </label>
          )}
          <small>
            {!Number.isFinite(n.amount.value) ? (
              "Enter a known amount"
            ) : (
              <>
                {n.basis === "food_estimate" ? "Estimated" : "Recorded"}: {n.amount.low}–{n.amount.high}{" "}
                {n.unit}
                {n.notes ? ` · ${n.notes}` : ""}
              </>
            )}
          </small>
          <button className="text-btn delete-btn" onClick={() => update(items.filter((_, j) => j !== i))}>
            Remove nutrient
          </button>
        </div>
      ))}
      <button
        className="btn secondary"
        onClick={() =>
          update([
            ...items,
            {
              nutrient: "vitamin_d",
              amount: { value: NaN, low: NaN, high: NaN },
              unit: "mcg",
              form: "unspecified",
              basis: "label",
              notes: "",
            },
          ])
        }
        disabled={items.length >= 64}
      >
        Add nutrient from label
      </button>
      <small>
        Save only known amounts. Vitamin D can use mcg or IU. Other activity units are not converted.
      </small>
    </details>
  );
}
