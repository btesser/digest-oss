"use client";
import { useState } from "react";
import { clientApi } from "@/lib/client-api";
import { batchRecipe } from "@/lib/recipe";
import { type MealBreakdown } from "@/lib/meal";
import { SaveButton, num } from "./strategy-shared";
export function SaveRecipe({ meal, title }: { meal: MealBreakdown; title: string }) {
  const [name, rename] = useState(title);
  const [amount, set] = useState("1"),
    [unit, choose] = useState<"serving" | "g">("serving");
  const [done, saved] = useState(false);
  const calories = meal.totals.calories;
  return (
    <details className="st-quick">
      <summary>Save as a reusable recipe</summary>
      {done ? (
        <p role="status">Saved to Foods. Choose this recipe when logging a meal to scale the portion.</p>
      ) : (
        <>
          <p>
            These portions make one batch. Set the total number of servings or the cooked weight of the
            batch. Enzymes, supplements and photos stay with the original meal.
          </p>
          <div className="st-fields">
            <label>
              Recipe name
              <input maxLength={180} value={name} onChange={(e) => rename(e.target.value)} />
            </label>
            <label>
              Batch yield
              <input
                type="number"
                inputMode="decimal"
                min="0"
                value={amount}
                onChange={(e) => set(e.target.value)}
              />
            </label>
            <label>
              Yield unit
              <select value={unit} onChange={(e) => choose(e.target.value as typeof unit)}>
                <option value="serving">Servings</option>
                <option value="g">Grams</option>
              </select>
            </label>
          </div>
          {+amount > 0 && calories && meal.components.every((c) => c.macros.calories) && (
            <p>
              {num((calories.value * (unit === "g" ? 100 : 1)) / +amount)} kcal per{" "}
              {unit === "g" ? "100 g" : "serving"}
            </p>
          )}
          <SaveButton
            disabled={!name.trim() || +amount <= 0}
            save={async () => {
              const food = batchRecipe(meal, name, +amount, unit);
              await clientApi("/api/foods", { method: "POST", body: JSON.stringify({ food }) });
              saved(true);
            }}
          >
            Save recipe
          </SaveButton>
        </>
      )}
    </details>
  );
}
