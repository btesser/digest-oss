"use client";
import { blankDose, doseInput, normalizeDose, doseTotal, type DoseRecord } from "@/lib/dose";
const num = (v: string) => (v === "" ? null : Number(v));
export function DoseFields({
  value,
  onChange,
  peptide = false,
}: {
  value?: DoseRecord;
  onChange: (v: DoseRecord) => void;
  peptide?: boolean;
}) {
  const v = value || blankDose();
  const parsed = doseInput.safeParse(v);
  const effective = parsed.success ? normalizeDose(v) : null;
  function update(p: Partial<DoseRecord>) {
    onChange({ ...v, ...p });
  }
  return (
    <section className="dose-fields">
      <div className="two-fields">
        <label>
          Dosage per unit
          <input
            aria-label="Dosage per unit"
            type="number"
            min="0"
            step="any"
            value={v.dilution ? (effective?.amountPerUnit ?? "") : (v.amountPerUnit ?? "")}
            readOnly={Boolean(v.dilution)}
            placeholder={v.dilution ? "From recorded solution" : "Unknown"}
            onChange={(e) => update({ amountPerUnit: num(e.target.value) })}
          />
        </label>
        <label>
          Strength unit
          <input
            aria-label="Strength unit"
            maxLength={60}
            value={v.dilution ? v.dilution.amountUnit : v.amountUnit}
            readOnly={Boolean(v.dilution)}
            placeholder="mg, mcg, IU, lipase units…"
            onChange={(e) => update({ amountUnit: e.target.value })}
          />
        </label>
      </div>
      <div className="two-fields">
        <label>
          Unit type
          <input
            aria-label="Unit type"
            maxLength={60}
            value={v.unitName}
            placeholder="tablet, capsule, spray, mL…"
            onChange={(e) => update({ unitName: e.target.value })}
          />
        </label>
        <label>
          Number of units
          <input
            aria-label="Number of units"
            type="number"
            min="0"
            step="any"
            value={v.numberOfUnits ?? ""}
            placeholder="Unknown"
            onChange={(e) => update({ numberOfUnits: num(e.target.value) })}
          />
        </label>
      </div>
      {peptide && (
        <>
          <label className="dose-check">
            <input
              type="checkbox"
              checked={Boolean(v.dilution)}
              onChange={(e) =>
                update({
                  dilution: e.target.checked
                    ? {
                        substanceAmount: null,
                        amountUnit: "mg",
                        finalVolumeMl: null,
                        volumePerUnitMl: null,
                      }
                    : null,
                  amountPerUnit: null,
                  amountUnit: "",
                })
              }
            />{" "}
            Use a recorded prepared-solution dilution
          </label>
          {v.dilution && (
            <div className="dilution-fields">
              <p>Record the existing solution’s total substance amount and final volume.</p>
              <div className="two-fields">
                <label>
                  Substance amount in solution
                  <input
                    aria-label="Substance amount in solution"
                    type="number"
                    min="0"
                    step="any"
                    value={v.dilution.substanceAmount ?? ""}
                    onChange={(e) =>
                      update({ dilution: { ...v.dilution!, substanceAmount: num(e.target.value) } })
                    }
                  />
                </label>
                <label>
                  Substance amount unit
                  <select
                    aria-label="Substance amount unit"
                    value={v.dilution.amountUnit}
                    onChange={(e) =>
                      update({
                        dilution: { ...v.dilution!, amountUnit: e.target.value as "mg" | "mcg" | "g" },
                      })
                    }
                  >
                    <option value="mg">mg</option>
                    <option value="mcg">mcg</option>
                    <option value="g">g</option>
                  </select>
                </label>
              </div>
              <label>
                Final solution volume (mL)
                <input
                  aria-label="Final solution volume (mL)"
                  type="number"
                  min="0"
                  step="any"
                  value={v.dilution.finalVolumeMl ?? ""}
                  onChange={(e) =>
                    update({ dilution: { ...v.dilution!, finalVolumeMl: num(e.target.value) } })
                  }
                />
              </label>
              {v.unitName.toLowerCase() !== "ml" && (
                <label>
                  Recorded volume per unit (mL)
                  <input
                    aria-label="Recorded volume per unit (mL)"
                    type="number"
                    min="0"
                    step="any"
                    value={v.dilution.volumePerUnitMl ?? ""}
                    placeholder="Enter from your device/product record"
                    onChange={(e) =>
                      update({ dilution: { ...v.dilution!, volumePerUnitMl: num(e.target.value) } })
                    }
                  />
                </label>
              )}
              <small>
                Final volume is the prepared solution’s total volume. No syringe scale, drop size, spray
                volume or blend ratio is assumed.
              </small>
            </div>
          )}
        </>
      )}
      <div className="dose-result">
        {effective && doseTotal(effective) !== null ? (
          <>
            <strong>
              Recorded total:{" "}
              {doseTotal(effective)!.toLocaleString("en-US", { maximumSignificantDigits: 10 })}{" "}
              {effective.amountUnit}
            </strong>
            <small>
              {effective.amountPerUnit} {effective.amountUnit} per {effective.unitName} ×{" "}
              {effective.numberOfUnits} {effective.unitName}
            </small>
          </>
        ) : (
          <small>
            {!parsed.success
              ? parsed.error.issues[0]?.message
              : "Enter the strength and number of units to show a total. Unknown values can stay blank."}
          </small>
        )}
      </div>
    </section>
  );
}
