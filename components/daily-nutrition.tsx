"use client";
import { useMemo } from "react";
import { ArrowUpRight } from "lucide-react";
import { planFor, targetsFor } from "@/lib/strategy";
import { emptyStrategy, type Strategy } from "@/lib/strategy-schema";
import { Meter, num } from "./strategy-shared";
import { colors } from "@/lib/dashboard";
import { MacroBars } from "./macro-bars";
import { shiftCalendarDay } from "@/lib/journal-trends";
import { type JournalEntry, dateKey } from "@/lib/journal";
import { dailyNutrition } from "@/lib/daily-nutrition";
import { macroKeys } from "@/lib/meal";
import { nutrientAmountLabel } from "@/lib/nutrients";
export function DailyNutritionView({
  entries,
  day,
  entriesLimited = false,
  onExplore,
  strategy = emptyStrategy,
}: {
  strategy?: Strategy;
  onExplore: () => void;
  entries: JournalEntry[];
  day: string;
  entriesLimited?: boolean;
}) {
  const week = useMemo(() => {
    const grouped = new Map<string, JournalEntry[]>();
    for (const entry of entries) {
      const key = dateKey(entry.occurredAt);
      if (!grouped.has(key)) grouped.set(key, []);
      grouped.get(key)!.push(entry);
    }
    return Array.from({ length: 7 }, (_, i) => {
      const key = shiftCalendarDay(day, i - 6);
      return dailyNutrition(grouped.get(key) ?? [], key, entries);
    });
  }, [entries, day]);
  const plan = planFor(strategy.plans, day);
  const targets = plan && targetsFor(plan, day);
  const partial =
    strategy.days[day] === "partial" ||
    entries.some(
      (e) =>
        e.kind === "meal" &&
        dateKey(e.occurredAt) === day &&
        e.details.meal?.consumption !== "planned" &&
        (!e.details.meal?.components.length || e.details.meal.consumption === "unknown"),
    );
  const data = week[6],
    d = data.rows.find((r) => r.nutrient === "vitamin_d")!;
  return (
    <section className="card daily-nutrition">
      <div className="section-head">
        <div>
          <span className="eyebrow">CONFIRMED FOOD + SUPPLEMENTS</span>
          <h2>Daily nutrition</h2>
        </div>
        <button className="explore-macros" onClick={onExplore}>
          View trends <ArrowUpRight size={15} />
        </button>
      </div>
      <div className="daily-macro-grid">
        {macroKeys.map((k) => {
          const row = data.rows.find((r) => r.nutrient === k);
          const target = targets?.[k];
          const delta = target != null && row?.total ? target - row.total.value : undefined;
          return (
            <div key={k}>
              <span>
                {
                  {
                    calories: "Calories",
                    protein_g: "Protein",
                    carbs_g: "Carbs",
                    fat_g: "Fat",
                    fiber_g: "Fiber",
                  }[k]
                }
              </span>
              <strong>
                {row?.total ? Math.round(row.total.value).toLocaleString() : "—"}
                <small>{k === "calories" ? "kcal" : "g"}</small>
              </strong>
              {target != null && (
                <div className="st-progress">
                  <Meter share={target ? (row?.total?.value ?? 0) / target : 0} color={colors[k]} />
                  <small>
                    {num(target)} {k === "calories" ? "kcal" : "g"} goal
                  </small>
                  <small>
                    {delta == null
                      ? "No amount"
                      : partial || row?.unknownFoodComponents
                        ? "Partial total"
                        : num(Math.abs(delta)) + (delta < 0 ? " over" : " left")}
                  </small>
                </div>
              )}
              <MacroBars
                metric={k}
                values={week.map((w) => w.rows.find((r) => r.nutrient === k)?.total?.value)}
              />
              <small>
                {row?.total
                  ? row.total.low !== row.total.high
                    ? `${Math.round(row.total.low)}–${Math.round(row.total.high)} ${row.unit}`
                    : "Recorded amount"
                  : "Not recorded"}
              </small>
            </div>
          );
        })}
      </div>
      <p className="week-caption">
        7 days through {day} · {process.env.NEXT_PUBLIC_DIGEST_TIMEZONE || "UTC"} · Gray marks indicate
        missing amounts.
      </p>
      <details className="daily-vitamin-details">
        <summary>Vitamin D & all nutrients</summary>
        <div className="daily-vitamin">
          <span>Vitamin D</span>
          <strong>{nutrientAmountLabel(d.total, d.unit)}</strong>
          {d.total && (
            <small>
              {nutrientAmountLabel(
                { value: d.total.value * 40, low: d.total.low * 40, high: d.total.high * 40 },
                "IU",
              )}
            </small>
          )}
          <small>
            Food {nutrientAmountLabel(d.food, d.unit)} · Supplements{" "}
            {nutrientAmountLabel(d.supplements, d.unit)}
          </small>
          <small>
            Known D3 subtotal: {nutrientAmountLabel(d.knownD3, "mcg")}. Other or unspecified vitamin D stays
            separate.
          </small>
        </div>
        <p className="meal-limit">
          Logged subtotal; missing amounts are not zero.{" "}
          {d.unknownFoodComponents > 0 &&
            `${d.unknownFoodComponents} food portion(s) lack a vitamin D estimate. `}
          {data.unquantifiedDoses > 0 &&
            `${data.unquantifiedDoses} taken dose(s) need nutrient amounts or a unit count. `}
          {data.unknownMeals > 0 && `${data.unknownMeals} meal(s) need a saved food breakdown. `}
          {data.excludedPlanned > 0 &&
            `${data.excludedPlanned} planned or unconfirmed intake(s) excluded. `}
          {data.pendingReviews > 0 && "Apply pending meal reviews to include their estimates. "}Logged
          intake, not absorbed amount.
        </p>
        <details>
          <summary>All nutrients & sources ({data.rows.length})</summary>
          <div className="nutrient-table-scroll">
            <table className="nutrient-table">
              <thead>
                <tr>
                  <th>Nutrient</th>
                  <th>Food</th>
                  <th>Supplements</th>
                  <th>Combined</th>
                </tr>
              </thead>
              <tbody>
                {data.rows.map((r) => (
                  <tr key={r.nutrient}>
                    <th>
                      {r.label}
                      <small>
                        {r.estimated ? "Includes estimates. " : ""}
                        {r.unknownFoodComponents > 0
                          ? `${r.unknownFoodComponents} food portion(s) unquantified`
                          : ""}
                      </small>
                    </th>
                    <td>{nutrientAmountLabel(r.food, r.unit)}</td>
                    <td>{nutrientAmountLabel(r.supplements, r.unit)}</td>
                    <td>{nutrientAmountLabel(r.total, r.unit)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {data.rows
            .filter((r) => r.contributions.length)
            .map((r) => (
              <details className="nutrient-sources" key={r.nutrient}>
                <summary>{r.label} sources</summary>
                {r.contributions.map((c, i) => (
                  <p key={i}>
                    {c.name} · {c.source} · {nutrientAmountLabel(c.amount, r.unit)}
                    {c.form !== "unspecified" ? ` · ${c.form.toUpperCase()}` : ""}
                    <small>
                      {c.basis.replaceAll("_", " ")}
                      {c.notes ? ` · ${c.notes}` : ""}
                    </small>
                  </p>
                ))}
              </details>
            ))}
        </details>
      </details>
      <p className="nutrition-note">
        {entriesLimited && "Only loaded entries are included; load older entries for earlier dates. "}Logged
        subtotals. Unknown amounts are not zero.
        {data.unknownMeals > 0 ? ` ${data.unknownMeals} meal(s) need a food breakdown.` : ""}
        {data.excludedPlanned > 0
          ? ` ${data.excludedPlanned} planned or unconfirmed intake(s) excluded.`
          : ""}
      </p>
    </section>
  );
}
