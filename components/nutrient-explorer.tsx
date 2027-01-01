"use client";
import { useState } from "react";
import { nutrientKeys, nutrientDefinitions, type NutrientKey } from "@/lib/nutrients";
import { nutrientSummary, planFor, targetsFor } from "@/lib/strategy";
import { HistoryChart, Meter, num, SaveButton, type StrategyProps } from "./strategy-shared";
import { macroKeys } from "@/lib/meal";

export function NutrientExplorer({ days, history, strategy, save, go, openDay, today }: StrategyProps) {
  const [key, select] = useState<NutrientKey>("protein_g");
  const [target, set] = useState("");
  const [filter, search] = useState("");
  const plan = planFor(strategy.plans, today);
  const listed = nutrientKeys
    .map((k) => ({ k, ...nutrientDefinitions[k], ...nutrientSummary(days, k, strategy, today) }))
    .sort((a, b) => Number(!!plan?.targets[b.k]) - Number(!!plan?.targets[a.k]) || b.known - a.known);
  const item = listed.find((r) => r.k === key)!;
  const { unit, label } = item;
  const before = nutrientSummary(history.slice(-2 * days.length, -days.length), key, strategy, today);
  const series = days.map((d) => {
    const p = planFor(strategy.plans, d.day);
    const partial =
      d.incomplete.includes(key) ||
      strategy.days[d.day] === "partial" ||
      d.unresolved ||
      ((d.values.meals ?? 0) < 2 && strategy.days[d.day] !== "complete");
    return {
      day: d.day,
      observed: partial ? undefined : d.values[key],
      partial: partial ? d.values[key] : undefined,
      target: p ? targetsFor(p, d.day)[key] : undefined,
    };
  });
  const macro = macroKeys.some((k) => k === key);
  function apply(n?: number) {
    if (!plan) throw new Error("Set a nutrition plan first.");
    const next = { ...plan, start: today, targets: { ...plan.targets, [key]: n } };
    return save({ ...strategy, plans: [...strategy.plans.filter((p) => p.start !== today), next] }).then(
      () => set(""),
    );
  }
  return (
    <>
      <section className="nd-panel">
        <div className="nd-row">
          <h2>Nutrient intake</h2>
          <select
            aria-label="Nutrient to explore"
            value={key}
            onChange={(e) => {
              select(e.target.value as NutrientKey);
              set("");
            }}
          >
            {listed.map((r) => (
              <option key={r.k} value={r.k}>
                {r.label} · {r.unit}
              </option>
            ))}
          </select>
        </div>
        <div className="st-summary">
          <div>
            Average · {item.complete} days
            <strong>
              {num(item.avg, 2)} {unit}
            </strong>
          </div>
          <div>
            Prior · {before.complete} days
            <strong>
              {num(before.avg, 2)} {unit}
            </strong>
          </div>
          <div>
            Target · {item.paired} days
            <strong>{item.share != null ? num(item.share * 100) + "%" : "—"}</strong>
          </div>
        </div>
        <HistoryChart data={series} units={unit} bar openDay={openDay} />
        <p>
          {label} · Green bars have amounts for all saved portions on qualifying food days. Tan bars are
          subtotals. Dashes show the target in effect. Averages exclude today, unresolved and partial days.
          Unknown amounts stay blank.
        </p>
        <p>
          Including incomplete nutrient records, {item.known} finished days averaged {num(item.subtotal, 2)}{" "}
          {unit} logged. Intake includes quantified supplements.
        </p>
        {!plan || macro ? (
          <button className="text-btn" onClick={() => go("Strategy")}>
            {plan ? "Edit macros in Strategy" : "Create a plan to set targets"} →
          </button>
        ) : (
          <div className="st-actions">
            <label>
              {label} · {unit} per day
              <input
                type="number"
                inputMode="decimal"
                placeholder={plan.targets[key]?.toString() ?? "Your target"}
                value={target}
                onChange={(e) => set(e.target.value)}
              />
            </label>
            <SaveButton disabled={+target <= 0 || +target > 1e9} save={() => apply(+target)}>
              Set from today
            </SaveButton>
            {plan.targets[key] != null && (
              <SaveButton secondary save={() => apply()}>
                Remove target
              </SaveButton>
            )}
          </div>
        )}
      </section>
      <div className="st-split">
        <section className="nd-panel">
          <h2>Top sources of {label.toLowerCase()}</h2>
          <p>
            Share of the {num(item.sum, 2)} {unit} recorded across {item.known} days, including subtotals.
          </p>
          <div className="st-scroll">
            {item.foods.map((f) => (
              <div className="st-source" key={f.source + f.name}>
                <div className="nd-row">
                  <strong>{f.name}</strong>
                  <b>
                    {num(f.amount, 2)} {unit}
                  </b>
                </div>
                <Meter share={f.amount / item.sum} color={f.source === "Food" ? "#397358" : "#9674ae"} />
                <small>
                  {f.source} · {f.days} days · {num((f.amount / item.sum) * 100, 1)}%
                </small>
              </div>
            ))}
            {!item.foods.length && <p>No positive amounts recorded in this period.</p>}
          </div>
        </section>
        <section className="nd-panel">
          <h2>All nutrients</h2>
          <p>Tap a nutrient for its sources and daily chart.</p>
          <input
            aria-label="Filter nutrients"
            placeholder="Find a nutrient"
            type="search"
            value={filter}
            onChange={(e) => search(e.target.value)}
          />
          <div className="st-scroll st-candidates">
            {listed
              .filter((r) => r.label.toLowerCase().includes(filter.toLowerCase()))
              .map((r) => (
                <button
                  key={r.k}
                  aria-pressed={key === r.k}
                  onClick={() => {
                    select(r.k);
                    set("");
                    window.scrollTo(0, 0);
                  }}
                >
                  <span>
                    {r.label}
                    <small>
                      {r.known} logged · {r.complete} counted
                    </small>
                  </span>
                  <b>
                    {num(r.avg, 2)} {r.unit}
                    {r.share != null && <small>{num(r.share * 100)}% of target</small>}
                  </b>
                </button>
              ))}
          </div>
        </section>
      </div>
    </>
  );
}
