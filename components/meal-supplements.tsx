"use client";
import { type MealSupplement } from "@/lib/journal";
import { type Substance } from "@/lib/substances";
import { blankDose } from "@/lib/dose";
import { DoseFields } from "@/components/dose-fields";
import { NutrientFields } from "@/components/nutrient-fields";
export function MealSupplements({
  value,
  substances,
  newId,
  onChange,
}: {
  value: MealSupplement[];
  substances: Substance[];
  newId: () => string;
  onChange: (v: MealSupplement[]) => void;
}) {
  const change = (id: string, patch: Partial<MealSupplement>) =>
    onChange(value.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  return (
    <div className="meal-supplements">
      <h3>Other supplements with this meal</h3>
      <label>
        Add from your routine
        <select
          aria-label="Add meal supplement"
          value=""
          disabled={value.length >= 20}
          onChange={(e) => {
            const s = substances.find((s) => s.id === e.target.value);
            if (s)
              onChange([
                ...value,
                {
                  id: newId(),
                  substanceId: s.id,
                  name: s.name,
                  doseRecord: s.dosePreset ? JSON.parse(JSON.stringify(s.dosePreset)) : blankDose(),
                  nutrientProfile: s.nutrientProfile
                    ? JSON.parse(JSON.stringify(s.nutrientProfile))
                    : undefined,
                  change: "planned",
                },
              ]);
          }}
        >
          <option value="">Choose an item…</option>
          {substances
            .filter((s) => s.status !== "archived")
            .map((s) => (
              <option value={s.id} key={s.id}>
                {s.name}
              </option>
            ))}
        </select>
      </label>
      <small>
        Confirm each actual dose. Nutrients count once in your daily total. Add new products in Routine.
      </small>
      {value.map((s) => (
        <details key={s.id} className="meal-component" open>
          <summary>
            {s.name} · {s.change}
          </summary>
          <div className="component-detail">
            <label>
              Intake status
              <select
                value={s.change}
                onChange={(e) => change(s.id, { change: e.target.value as MealSupplement["change"] })}
              >
                <option value="planned">Planned, not yet taken</option>
                <option value="taken">Taken</option>
                <option value="skipped">Skipped</option>
              </select>
            </label>
            <DoseFields
              value={s.doseRecord}
              peptide={substances.find((x) => x.id === s.substanceId)?.category === "peptide"}
              onChange={(doseRecord) => change(s.id, { doseRecord })}
            />
            <NutrientFields
              value={s.nutrientProfile}
              unitName={s.doseRecord.unitName}
              onChange={(nutrientProfile) => change(s.id, { nutrientProfile })}
            />
            <button
              className="text-btn delete-btn"
              onClick={() => onChange(value.filter((x) => x.id !== s.id))}
            >
              Remove from meal
            </button>
          </div>
        </details>
      ))}
    </div>
  );
}
