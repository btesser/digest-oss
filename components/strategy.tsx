"use client";
import { useState } from "react";
import { ArrowUpRight, ChevronRight, Download, Scale, Settings2 } from "lucide-react";
import {
  expenditure,
  factor,
  planFor,
  qualify,
  smoothed,
  targetsFor,
  weekdays,
  weekSummary,
  weekday,
} from "@/lib/strategy";
import { planInput, type Plan, type Strategy } from "@/lib/strategy-schema";
import { shiftCalendarDay } from "@/lib/journal-trends";
import { macroKeys } from "@/lib/meal";
import { metricByKey } from "@/lib/dashboard";
import { HistoryChart, label, num, signed, Meter, SaveButton, type StrategyProps } from "./strategy-shared";

const modes = { maintain: "Maintain", lose: "Lose", gain: "Gain", manual: "Manual" };
function planningCalories(estimate: number | undefined, mode: Plan["mode"], adjustment: number) {
  if (!estimate || mode === "manual") return;
  return estimate + (mode === "gain" ? adjustment : mode === "lose" ? -adjustment : 0);
}
function replacePlan(plans: Plan[], next: Plan) {
  return [...plans.filter((p) => p.start !== next.start), next].sort((a, b) =>
    a.start.localeCompare(b.start),
  );
}
type Data = ReturnType<typeof expenditure>;
function PlanEditor({
  strategy,
  save,
  end,
  today,
  history,
  estimate,
  close,
}: StrategyProps & { estimate?: number; close: () => void }) {
  const original = planFor(strategy.plans, today);
  const [p, set] = useState<Plan>(
    original ?? {
      start: today,
      mode: "maintain",
      calories: 0,
      adjustment: 0,
      shares: weekdays.map(() => 100),
      targets: {},
      carbBalance: false,
    },
  );
  const [start, setStart] = useState(today);
  const [goal, setGoal] = useState(
    original?.goalKg ? String(Number((original.goalKg * factor(strategy.unit)).toFixed(2))) : "",
  );
  const suggested = planningCalories(estimate, p.mode, p.adjustment);
  const [split, setSplit] = useState(p.shares.some((v) => v !== 100));
  const shares = split ? p.shares : weekdays.map(() => 100);
  const targets = weekdays.map((_, i) =>
    targetsFor({ ...p, shares }, shiftCalendarDay(start || today, i - weekday(start || today))),
  );
  const latest = smoothed(history.filter((r) => r.day <= (start || today))).findLast(
    (d) => d.trend != null,
  )?.trend;
  const incomplete =
    p.carbBalance &&
    (!p.targets.protein_g || !p.targets.fat_g || targets.some((t) => (t.carbs_g ?? 0) < 0));
  const issues =
    !start || start > today
      ? "Choose a start date through today."
      : !p.calories || p.calories < 1
        ? "Enter a daily calorie target."
        : (p.mode === "gain" || p.mode === "lose") && p.adjustment <= 0
          ? "Set the size of your planned difference."
          : incomplete
            ? "To balance carbs, set protein and fat within each day’s calorie budget."
            : shares.some((x) => x < 50 || x > 150)
              ? "Use a share of 50–150 for each day."
              : "";
  return (
    <div className="st-editor">
      <div className="nd-row">
        <h3>Nutrition plan</h3>
        <button className="text-btn" onClick={close}>
          Cancel
        </button>
      </div>
      <div className="st-fields">
        <label>
          Goal
          <select value={p.mode} onChange={(e) => set({ ...p, mode: e.target.value as Plan["mode"] })}>
            {Object.entries(modes).map(([key, v]) => (
              <option key={key} value={key}>
                {v}
              </option>
            ))}
          </select>
        </label>
        <label>
          Start date
          <input
            type="date"
            min="2020-04-01"
            max={today}
            value={start}
            onChange={(e) => setStart(e.target.value)}
          />
        </label>
        <label>
          Goal weight · {strategy.unit}
          <input
            type="number"
            inputMode="decimal"
            placeholder="Optional"
            min="0"
            value={goal}
            onChange={(e) => setGoal(e.target.value)}
          />
        </label>
        {(p.mode === "lose" || p.mode === "gain") && (
          <label>
            {p.mode === "gain" ? "Surplus" : "Deficit"} · kcal/day
            <input
              type="number"
              inputMode="numeric"
              min="0"
              max="2000"
              value={p.adjustment || ""}
              onChange={(e) => set({ ...p, adjustment: +e.target.value })}
            />
          </label>
        )}
        <label>
          Average kcal/day
          <input
            type="number"
            inputMode="numeric"
            value={p.calories || ""}
            onChange={(e) => set({ ...p, calories: +e.target.value })}
          />
        </label>
      </div>
      {suggested && suggested > 0 ? (
        <button className="text-btn" onClick={() => set({ ...p, calories: suggested })}>
          Use maintenance {p.mode === "gain" ? "plus surplus" : p.mode === "lose" ? "minus deficit" : ""} ·{" "}
          {num(suggested)} kcal
        </button>
      ) : (
        <p>
          Enter your own targets.{" "}
          {p.mode !== "manual" && "An estimate becomes available for planning once coverage improves."}
        </p>
      )}
      <h3>Daily macros</h3>
      <div className="st-fields">
        {macroKeys.slice(1).map((k) => (
          <label key={k}>
            {metricByKey[k].label} · g
            <input
              type="number"
              inputMode="decimal"
              min="0"
              placeholder={k === "carbs_g" && p.carbBalance ? "Balanced" : "Optional"}
              disabled={k === "carbs_g" && p.carbBalance}
              value={k === "carbs_g" && p.carbBalance ? "" : (p.targets[k] ?? "")}
              onChange={(e) =>
                set({ ...p, targets: { ...p.targets, [k]: e.target.value ? +e.target.value : undefined } })
              }
            />
          </label>
        ))}
      </div>
      <label className="st-check">
        <input
          type="checkbox"
          checked={p.carbBalance}
          onChange={(e) => set({ ...p, carbBalance: e.target.checked })}
        />{" "}
        Use remaining calories for carbs after protein and fat
      </label>
      <label className="st-check">
        <input type="checkbox" checked={split} onChange={(e) => setSplit(e.target.checked)} /> Shift
        calories between days
      </label>
      {split && (
        <p>
          Adjust each day’s relative share from 50 to 150. The week stays at {num(p.calories * 7)} kcal.
        </p>
      )}
      {(split || p.carbBalance) && (
        <div className="st-week">
          {weekdays.map((day, i) => (
            <label key={day}>
              {day}
              {split && (
                <input
                  type="number"
                  aria-label={day + " calorie share"}
                  inputMode="numeric"
                  value={p.shares[i] || ""}
                  onChange={(e) =>
                    set({ ...p, shares: p.shares.map((v, j) => (i === j ? +e.target.value : v)) })
                  }
                />
              )}
              <b>{num(targets[i].calories)}</b>
              {p.carbBalance && <small>{num(targets[i].carbs_g)} g</small>}
            </label>
          ))}
        </div>
      )}
      {issues && <p>{issues}</p>}
      {end !== today && (
        <p>
          Viewing {label(end)}. The new plan takes effect from {start}.
        </p>
      )}
      <SaveButton
        disabled={!!issues}
        save={async () => {
          const goalKg = goal ? +goal / factor(strategy.unit) : undefined;
          const sameGoal =
            original?.goalKg != null && goalKg != null && Math.abs(original.goalKg - goalKg) < 0.01;
          const plan = planInput.safeParse({
            ...p,
            start,
            shares,
            goalKg,
            startKg: sameGoal ? original?.startKg : latest,
            adjustment: p.mode === "gain" || p.mode === "lose" ? p.adjustment : 0,
          });
          if (!plan.success)
            throw new Error("Use positive numbers and whole calories. Check the goal and weekday values.");
          await save({ ...strategy, plans: replacePlan(strategy.plans, plan.data) });
          close();
        }}
      >
        Save plan
      </SaveButton>
    </div>
  );
}
function Week({ history, strategy, end, openDay }: StrategyProps) {
  const summary = weekSummary(history, strategy, end);
  const { budget, week, planned, missing } = summary;
  const through = week.filter((d) => d.day <= end && d.target != null);
  const known = through.reduce((s, d) => s + (d.amount ?? d.logged ?? 0), 0);
  const running = through.reduce((s, d) => s + d.target!, 0);
  const peak = Math.max(1, ...week.flatMap((d) => [d.target ?? 0, d.amount ?? d.logged ?? 0]));
  return (
    <section className="nd-panel st-budget">
      <div className="nd-row">
        <h2>Week of {label(week[0].day)}</h2>
        <span className="st-caption">
          {planned ? num(budget) + " kcal · " + planned + " planned days" : "Logged calories"}
        </span>
      </div>
      <div className="st-week">
        {week.map((d, i) => (
          <button
            key={d.day}
            disabled={d.day > end}
            aria-label={"Open week date " + d.day}
            onClick={() => openDay(d.day)}
            aria-current={d.day === end ? "date" : undefined}
          >
            <span>{weekdays[i]}</span>
            <div className="st-column">
              <i
                style={{
                  height: ((d.amount ?? d.logged ?? 0) / peak) * 100 + "%",
                  background: d.amount === undefined ? "#d1b694" : undefined,
                }}
              />
              {d.target !== undefined && <b style={{ bottom: (d.target / peak) * 100 + "%" }} />}
            </div>
            <strong>{num(d.amount ?? d.logged)}</strong>
            <small>{num(d.target)}</small>
          </button>
        ))}
      </div>
      <p>
        Green counts toward maintenance. Tan is a subtotal. The line shows each day’s target. Dashes are
        missing or upcoming dates.
      </p>
      {planned > 0 && (
        <div className="st-note">
          <strong>
            {num(known)} of {num(running)} kcal logged through {label(end)}
          </strong>
          <Meter share={known / running} />
          <p>
            {missing || through.some((d) => d.day === end && d.logged != null && d.amount == null)
              ? "Week balance unavailable while past days or portions are incomplete."
              : num(Math.abs(budget - known)) +
                " kcal " +
                (known > budget ? "above" : "left in") +
                " the planned week."}
          </p>
        </div>
      )}
    </section>
  );
}
function CheckIn({ data, strategy, save, today, end }: StrategyProps & { data: Data }) {
  const [note, setNote] = useState("");
  const plan = planFor(strategy.plans, today);
  const next =
    plan && data.reliable ? planningCalories(data.estimate, plan.mode, plan.adjustment) : undefined;
  const last = strategy.checkins.at(-1);
  const due = shiftCalendarDay(today, -((weekday(today) - strategy.checkDay + 7) % 7));
  const done = !!last && last.day >= due;
  async function record(update: boolean) {
    const target = update ? next : plan?.calories;
    const plans =
      update && plan && target
        ? replacePlan(strategy.plans, { ...plan, start: today, calories: target })
        : strategy.plans;
    await save({
      ...strategy,
      plans,
      checkins: [
        ...strategy.checkins.filter((c) => c.day !== today),
        { day: today, note, estimate: data.estimate, target, decision: update ? "update" : "keep" },
      ],
    });
    setNote("");
  }
  return (
    <section className="nd-panel st-checkin">
      <div className="nd-row">
        <h2>Weekly check-in</h2>
        <select
          aria-label="Check-in day"
          value={strategy.checkDay}
          onChange={(e) => void save({ ...strategy, checkDay: +e.target.value }).catch(() => {})}
        >
          {weekdays.map((d, i) => (
            <option value={i} key={d}>
              {d}
            </option>
          ))}
        </select>
      </div>
      {end === today ? (
        <>
          <p>
            {done ? "Next check-in " + label(shiftCalendarDay(due, 7)) + "." : "Ready for review."}{" "}
            {data.used} intake days and {data.weights} weigh-in days in the estimate window.
          </p>
          {next && next > 0 && plan ? (
            <div className="st-note">
              <strong>
                {num(plan.calories)} → {num(next)} kcal/day
              </strong>
              <p>
                Based on estimated maintenance and your chosen {modes[plan.mode].toLowerCase()} goal. Only
                an accepted change updates your plan.
              </p>
            </div>
          ) : (
            <p>
              {!plan
                ? "Set a plan to compare your budget with each weekly estimate."
                : plan.mode === "manual"
                  ? "Your manual plan keeps the budget you set."
                  : "Keep your current targets while the estimate is provisional."}
            </p>
          )}
          <textarea
            rows={2}
            maxLength={400}
            placeholder="What changed this week?"
            aria-label="Check-in note"
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
          <div className="st-actions">
            {!!next && next > 0 && next !== plan?.calories && (
              <SaveButton
                disabled={
                  !!plan?.carbBalance &&
                  weekdays.some(
                    (_, i) =>
                      (targetsFor({ ...plan, calories: next }, shiftCalendarDay(today, i)).carbs_g ?? 0) <
                      0,
                  )
                }
                save={() => record(true)}
              >
                Accept change
              </SaveButton>
            )}
            <SaveButton secondary save={() => record(false)}>
              {last?.day === today ? "Replace today’s check-in" : plan ? "Keep targets" : "Save check-in"}
            </SaveButton>
          </div>
        </>
      ) : (
        <p>Return to Latest to check in.</p>
      )}
      {!!strategy.checkins.length && (
        <details>
          <summary>Check-in history</summary>
          {strategy.checkins
            .slice()
            .reverse()
            .map((c) => (
              <p key={c.day}>
                {c.day} · {c.decision === "update" ? "Updated" : "Kept"} · {num(c.target)} kcal target ·{" "}
                {num(c.estimate)} estimated maintenance
                <br />
                {c.note}
              </p>
            ))}
        </details>
      )}
    </section>
  );
}
function DayReview({
  days,
  history,
  strategy,
  end,
  save,
  openDay,
  today,
  focusDay,
}: StrategyProps & { focusDay?: string }) {
  const [day, change] = useState(focusDay ?? end);
  const focused = history.find((d) => d.day === day) ?? days.at(-1)!;
  const [manual, set] = useState("");
  function commit(value?: Strategy["days"][string]) {
    const flags = { ...strategy.days };
    if (value == null) delete flags[focused.day];
    else flags[focused.day] = value;
    return save({ ...strategy, days: flags }).then(() => set(""));
  }
  function download() {
    const rows = days.map((d) => {
      const intake = qualify(d, strategy);
      const p = planFor(strategy.plans, d.day);
      const est = expenditure(
        history.filter((r) => r.day <= d.day),
        strategy,
        today,
      );
      const target = p ? targetsFor(p, d.day).calories : undefined;
      return [
        d.day,
        d.values.calories,
        d.day < today ? intake.value : undefined,
        d.day < today ? intake.reason : "Open",
        target,
        d.values.weight,
        est.estimate,
        est.estimate == null ? "" : est.reliable ? "More complete" : "Provisional",
        est.used,
        est.weights,
      ];
    });
    const csv = [
      [
        "journal date",
        "Logged kcal",
        "Counted kcal",
        "Intake status",
        "Target kcal",
        "Weight kg",
        "Estimated maintenance kcal",
        "Estimate quality",
        "Intake days",
        "Weight days",
      ],
      ...rows,
    ]
      .map((r) => r.join(","))
      .join("\r\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    a.download = "digest-strategy-" + end + ".csv";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }
  const row = qualify(focused, strategy);
  return (
    <section className="nd-panel st-review" id="intake-review">
      <div className="nd-row">
        <h2>Logging history</h2>
        <button className="btn secondary" onClick={download}>
          <Download size={14} /> Save strategy CSV
        </button>
        <span className="st-caption">
          {days.filter((d) => d.day < today && qualify(d, strategy).value != null).length} counted days
        </span>
      </div>
      <p>
        Select a date to review. Green days count, tan days have partial logs, and blanks have no food
        total. Today stays open until midnight.
      </p>
      <div className="st-calendar">
        {days.map((d) => {
          const status = qualify(d, strategy);
          return (
            <button
              key={d.day}
              title={d.day + " · " + status.reason}
              aria-label={"Review " + d.day + " " + status.reason}
              aria-pressed={focused.day === d.day}
              className={
                d.day < today && status.value != null ? "counted" : d.values.meals ? "partial" : ""
              }
              onClick={() => {
                change(d.day);
                set("");
              }}
            >
              {d.day.endsWith("-01") || days[0].day === d.day ? (
                <small>{label(d.day)}</small>
              ) : (
                d.day.slice(-2)
              )}
            </button>
          );
        })}
      </div>
      <div className="st-note">
        <div className="nd-row">
          <h3>
            {label(focused.day)} · {focused.day === today ? "Today · " : ""}
            {row.reason}
          </h3>
          <button className="text-btn" onClick={() => openDay(focused.day)}>
            Journal <ArrowUpRight size={14} />
          </button>
        </div>
        <p>
          {num(focused.values.calories)} kcal logged · {num(focused.values.meals)} meals & snacks
          {row.reason === "Manual total" && " · " + num(row.value) + " kcal override"}
        </p>
        <div className="st-actions">
          <SaveButton secondary save={() => commit("partial")}>
            Mark partial
          </SaveButton>
          <SaveButton
            secondary
            disabled={
              !focused.values.meals ||
              !focused.values.calories ||
              focused.incomplete.includes("calories") ||
              focused.unresolved
            }
            save={() => commit("complete")}
          >
            Mark complete
          </SaveButton>
          {strategy.days[focused.day] != null && (
            <SaveButton secondary save={() => commit()}>
              Reset
            </SaveButton>
          )}
        </div>
        <div className="st-actions">
          <input
            type="number"
            inputMode="numeric"
            value={manual}
            onChange={(e) => set(e.target.value)}
            placeholder="Whole-day kcal"
            aria-label="Whole-day calories"
          />
          <SaveButton
            disabled={!Number.isInteger(+manual) || +manual <= 0 || +manual > 50000}
            save={() => commit(+manual)}
          >
            Use total
          </SaveButton>
        </div>
        <p>
          Manual totals replace calories for maintenance and the weekly budget. Meal details, nutrients and
          journal subtotals stay intact.
        </p>
      </div>
    </section>
  );
}

export function StrategyView(props: StrategyProps) {
  const { strategy, history, days, end, today, go, openDay } = props;
  const data = expenditure(history, strategy, today);
  const gaps = data.days.filter((d) => qualify(d, strategy).value == null);
  const [focus, setFocus] = useState({ day: end, id: 0 });
  function reviewDate(day: string) {
    setFocus((f) => ({ day, id: f.id + 1 }));
    requestAnimationFrame(() =>
      document.getElementById("intake-review")?.scrollIntoView({ block: "start" }),
    );
  }
  const [edit, setEdit] = useState(false);
  const [chart, setChart] = useState("weight");
  const plan = planFor(strategy.plans, end);
  const unit = strategy.unit;
  const weights = smoothed(history);
  const latest = weights.findLast((w) => w.trend !== undefined);
  const kg = factor(unit);
  const series =
    chart === "weight"
      ? weights.slice(-days.length).map((r) => ({
          day: r.day,
          observed: r.observed != null ? r.observed * kg : undefined,
          trend: r.trend != null ? r.trend * kg : undefined,
        }))
      : days.map((d) => {
          const p = planFor(strategy.plans, d.day);
          const q = qualify(d, strategy);
          const trend = expenditure(
            history.filter((r) => r.day <= d.day),
            strategy,
            today,
          ).estimate;
          return {
            day: d.day,
            observed: q.value,
            partial: q.value == null ? d.values.calories : undefined,
            trend,
            target: p ? targetsFor(p, d.day).calories : undefined,
          };
        });
  return (
    <>
      <div className="st-hero">
        <section className="st-energy">
          <div className="nd-row">
            <span className="eyebrow">MAINTENANCE</span>
            <span className="st-quality">
              {data.reliable ? "More complete" : data.estimate ? "Provisional" : "Building history"}
            </span>
          </div>
          <div className="st-total">
            {data.estimate && !data.reliable ? "≈ " : ""}
            {num(data.estimate)} <small>kcal/day</small>
          </div>
          <p>
            {data.days.length ? label(data.days[0].day) + " – " + label(data.days.at(-1)!.day) + " · " : ""}
            {data.days.length} finished days
          </p>
          <div className="st-stats">
            <div>
              Avg. intake<b>{num(data.intake)} kcal</b>
            </div>
            <div>
              Weight trend
              <b>
                {data.rate != null ? signed(data.rate * kg, 2) : "—"} {unit}/wk
              </b>
            </div>
          </div>
          <span className="nd-row">
            Intake days{" "}
            <b>
              {data.used}/{data.days.length}
            </b>
          </span>
          <Meter share={data.used / (data.days.length || 1)} />
          <span className="nd-row">
            Weigh-in days{" "}
            <b>
              {data.weights}/{data.days.length}
            </b>
          </span>
          <Meter share={data.weights / (data.days.length || 1)} />
          <p>
            {data.estimate === undefined
              ? "Needs 14+ days with food and weight coverage across the window."
              : data.reliable
                ? "Based on your logged intake and recent scale trend."
                : "Too uncertain for target changes. Food estimates and changes in water weight can shift this number."}
          </p>
        </section>
        <section className="nd-panel st-history">
          <div className="nd-row">
            <h2>{chart === "weight" ? "Weight trend" : "Energy balance"}</h2>
            <div className="st-toggle">
              {["weight", "energy"].map((c) => (
                <button key={c} aria-pressed={chart === c} onClick={() => setChart(c)}>
                  {c === "weight" ? "Weight" : "Calories"}
                </button>
              ))}
            </div>
          </div>
          <div className="st-measured">
            {chart === "weight" ? (
              <>
                {num(latest?.trend != null ? latest.trend * kg : undefined, 1)}{" "}
                <small>
                  {unit} · 7-day average {latest && "on " + label(latest.day)}
                </small>
              </>
            ) : (
              <>
                {data.balance === undefined ? "—" : signed(data.balance, 0)}{" "}
                <small>kcal/day · estimated balance</small>
              </>
            )}
          </div>
          <HistoryChart
            data={series}
            units={chart === "weight" ? unit : "kcal"}
            openDay={openDay}
            bar={chart === "energy"}
            goal={chart === "weight" && plan?.goalKg ? plan.goalKg * kg : undefined}
            trendLabel={chart === "weight" ? "7-day average" : "Maintenance"}
          />
          <p>
            {chart === "weight"
              ? "Dots show weigh-ins. The line averages at least 3 weigh-ins in 7 days."
              : "Bars show intake, tan marks excluded totals and the line estimates maintenance."}{" "}
            {plan && (chart === "energy" || plan.goalKg) ? "Dashes show your goal. " : ""}Tap a date to open
            Journal.
          </p>
          <button className="text-btn" onClick={() => go("Body")}>
            <Scale size={15} /> Log weight & measurements <ChevronRight size={14} />
          </button>
        </section>
      </div>
      {data.used > 0 && !data.reliable && (
        <section className="nd-panel st-gaps">
          <div className="nd-row">
            <h3>What affects this estimate?</h3>
            <span className="st-caption">
              {data.used} of {data.days.length} days counted
            </span>
          </div>
          {data.span && data.span[0] !== data.span[1] && (
            <p>
              The recorded portion sizes alone put the estimate between{" "}
              <b>
                {num(data.span[0])} and {num(data.span[1])} kcal/day
              </b>
              . This shows how much the meal estimates vary. It does not establish your calorie needs.
            </p>
          )}
          {data.rate != null && Math.abs(data.rate) >= 1 && (
            <p>
              Weight changed by {signed(data.rate * kg, 2)} {unit} per week in this window. A short stretch
              of rapid change makes maintenance harder to estimate.
            </p>
          )}
          {gaps.length > 0 && (
            <>
              <p>
                Review {gaps.length} excluded {gaps.length === 1 ? "date" : "dates"}. Add missing meals in
                Journal or enter a total if you know it.
              </p>
              <div className="st-tags">
                {gaps.map((d) => (
                  <button key={d.day} onClick={() => reviewDate(d.day)}>
                    {label(d.day)} · {qualify(d, strategy).reason}
                  </button>
                ))}
              </div>
            </>
          )}
          {!data.weights && (
            <button className="text-btn" onClick={() => go("Body")}>
              Log a weight →
            </button>
          )}
        </section>
      )}
      <details className="st-help">
        <summary>How Digest estimates maintenance</summary>
        <p>
          Up to 28 completed days ending on the selected date, starting with the first qualifying intake.
          Average logged calories minus an approximate 7,700 kcal per kg of estimated daily weight change.
          The rate uses the median of scale slopes at least 7 days apart. Water shifts, missing meals,
          portion estimates and absorption can all change the result. This is a rough energy balance
          estimate.
        </p>
        <p>
          Needs {data.required} intake days or more (60% minimum), including 3 in both the first and last
          week. Needs 6 weight days spanning 13 days, at least 2 in each end week and 5 eligible pairs.
          Estimates outside 500–15,000 kcal stay hidden. Planning requires 21+ days, 86% intake coverage, 12
          weigh-ins and less than 1 kg/week change.
        </p>
        {data.span && (
          <p>
            Using the saved portion lows and highs gives {num(data.span[0])}–{num(data.span[1])} kcal/day
            with the same weight trend. This range only reflects portion estimates.
          </p>
        )}
      </details>
      <section className="nd-panel st-plan">
        <div className="nd-row">
          <h2>{plan ? modes[plan.mode] + " · " + num(plan.calories) + " kcal/day" : "Set your targets"}</h2>
          <button className="btn secondary" onClick={() => setEdit(!edit)}>
            <Settings2 size={15} />
            {edit ? "Close" : plan ? "Edit plan" : "Create plan"}
          </button>
        </div>
        {plan ? (
          <>
            <p>
              Since {plan.start} · {num(plan.calories * 7)} kcal/week
              {plan.goalKg ? " · Goal " + num(plan.goalKg * kg, 1) + " " + unit : ""}
            </p>
            <div className="st-tags">
              {macroKeys.map((k) => {
                const t = targetsFor(plan, end)[k];
                return (
                  t != null && (
                    <span key={k}>
                      {metricByKey[k].label} · {num(t, 1)} {metricByKey[k].unit}
                    </span>
                  )
                );
              })}
            </div>
            <button className="text-btn" onClick={() => go("Nutrients")}>
              Track micronutrients <ChevronRight size={14} />
            </button>
          </>
        ) : (
          <p>
            Choose a daily budget, distribute it across the week and track macros. Only you can change a
            target.
          </p>
        )}
        {edit && (
          <PlanEditor
            {...props}
            estimate={data.reliable && end === today ? data.estimate : undefined}
            close={() => setEdit(false)}
          />
        )}
        {strategy.plans.length > 0 && (
          <details>
            <summary>Plan history</summary>
            {strategy.plans
              .slice()
              .reverse()
              .map((p) => (
                <p key={p.start}>
                  {p.start} · {modes[p.mode]} · {num(p.calories)} kcal/day
                </p>
              ))}
          </details>
        )}
      </section>
      <div className="st-split">
        <Week {...props} />
        <CheckIn {...props} data={data} />
      </div>
      <DayReview
        {...props}
        key={end + "-" + focus.id}
        focusDay={focus.id && history.some((r) => r.day === focus.day) ? focus.day : end}
      />
    </>
  );
}
