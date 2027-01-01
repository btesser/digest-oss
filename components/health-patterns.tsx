"use client";
import { experiments, rankCorrelations } from "@/lib/correlations.mts";
import { useState } from "react";
import { ArrowUpRight, ChevronRight } from "lucide-react";
import { CartesianGrid, ResponsiveContainer, ScatterChart, Scatter, Tooltip, XAxis, YAxis } from "recharts";
import { compare, mean, metricByKey, minimumPairs, numbers, type DashboardDay } from "@/lib/dashboard";
import { clockLabel } from "@/lib/health-signals";
import {
  mealCheck,
  type patterns,
  screenDays,
  splitGroups,
  topQuestions,
  type Question,
} from "@/lib/patterns";
import { shiftCalendarDay } from "@/lib/journal-trends";
import "./health-patterns.css";

const n = (v: number) => Number(v.toFixed(1)).toLocaleString("en-US");
const probability = (p: number) => (p < 0.001 ? "< 0.001" : p.toPrecision(3));
const signed = (r: number) => (r > 0 ? "+" : "") + r.toFixed(2);
const name = (key: string) => metricByKey[key].label;
const format = (key: string, v: number) =>
  key === "bedtime"
    ? clockLabel(Math.floor(v))
    : key === "strain"
      ? n(v) + " points"
      : ["blood", "red"].includes(key)
        ? n(100 * v) + "%"
        : n(v) + " " + metricByKey[key].unit;
const short = (d: string) =>
  new Date(d + "T12:00Z").toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
type Props = { days: DashboardDay[]; openDay: (day: string) => void };
type Finding = ReturnType<typeof patterns>[number];

function Comparison({
  item,
  select,
  previous,
}: {
  item: Finding;
  previous: DashboardDay[];
  select: (q: Question) => void;
}) {
  const { x, y, lag, points, r, groups, stable } = item;
  const earlier = compare(previous, x, y, lag, true);
  const timing = lag
    ? ["bedtime", "sleep_duration"].includes(y)
      ? "That night"
      : "Next day"
    : ["bedtime", "sleep_duration"].includes(x)
      ? "Wake date"
      : "Same day";
  return (
    <button className="hp-finding" onClick={() => select(item)}>
      <span className="hp-meta">
        {item.topic} · {timing} <ArrowUpRight size={16} />
      </span>
      <strong>
        {name(x)} → {name(y)}
      </strong>
      {groups && (
        <>
          {[false, true].map((upper) => {
            const v = upper ? groups.high : groups.low;
            const max = Math.max(Math.abs(groups.high), Math.abs(groups.low));
            return (
              <span className="hp-group" key={String(upper)}>
                <span>
                  {x === "bedtime" ? (upper ? "After" : "By") : upper ? ">" : "≤"}{" "}
                  {x === "strain" ? n(groups.cut) : format(x, groups.cut)} · n=
                  {upper ? groups.nHigh : groups.nLow}
                </span>
                <b>{format(y, v)}</b>
                {y !== "bedtime" && (
                  <i>
                    <i style={{ width: (max ? (Math.abs(v) / max) * 100 : 0) + "%" }} />
                  </i>
                )}
              </span>
            );
          })}
        </>
      )}
      <span className="hp-result">
        <b>r {r == null ? "—" : signed(r)}</b> · {points.length} days ·{" "}
        {stable ? "Same direction in both halves" : "Exploratory"}
        {previous.length > 0 && (
          <span className="hp-prior">
            Prior {previous.length} days · {earlier.r === null ? "No estimate" : "r " + signed(earlier.r)} ·{" "}
            {earlier.points.length} pairs
          </span>
        )}
      </span>
    </button>
  );
}

export function Discover({
  items,
  previous,
  select,
}: {
  items: Finding[];
  previous: DashboardDay[];
  select: (q: Question) => void;
}) {
  const [topic, setTopic] = useState("All");
  const [filter, setFilter] = useState("All");
  const ranked = rankCorrelations(items);
  const plans = experiments(ranked);
  const matches = ranked.filter((i) => topic === "All" || i.topic === topic);
  const visible = matches.filter((i) => filter === "All" || i.evidence === filter);
  const prior = screenDays(previous);
  const available = items.filter((i) => i.r !== null);
  const top = topQuestions(items);
  const early = items.find(
    (i) =>
      !i.stable &&
      i.groups &&
      i.r != null &&
      Math.abs(i.r) >= 0.25 &&
      metricByKey[i.x].group === "Nutrition",
  );
  const show = [...top];
  if (early && show.length < 3) show.push(early);
  return (
    <section className="hp-discover">
      <div className="nd-row">
        <h2>What moves together?</h2>
        <span className="hp-meta">
          {available.length} of {items.length} comparisons measurable
        </span>
      </div>
      <p>
        Each card compares average outcomes on either side of your median. Tap for dates and a weekday
        check. These patterns can occur by chance.
      </p>
      {show.length ? (
        <div className="hp-cards">
          {show.map((i) => (
            <Comparison key={i.x + i.y} item={i} previous={prior} select={select} />
          ))}
        </div>
      ) : (
        <p className="nd-empty">
          No clear pattern meets the screening rules in this period. Try 90 days or inspect individual
          comparisons below.
        </p>
      )}
      <section id="ranked" className="hp-all">
        <div className="nd-row">
          <h3>Ranked correlations</h3>
          <select aria-label="Correlation topic" value={topic} onChange={(e) => setTopic(e.target.value)}>
            {["All", ...new Set(items.map((i) => i.topic))].map((t) => (
              <option key={t} value={t}>
                {t === "All" ? "All topics" : t}
              </option>
            ))}
          </select>
        </div>
        <p>Strongest first by absolute r. The sign shows direction. Small samples can exaggerate strength.</p>
        <div className="hp-tabs" role="group" aria-label="Evidence">
          {["All", "Significant", "Potential", "Weak", "Insufficient data"].map((t) => (
            <button key={t} aria-pressed={filter === t} onClick={() => setFilter(t)}>
              {t} · {t === "All" ? matches.length : matches.filter((i) => i.evidence === t).length}
            </button>
          ))}
        </div>
        <div className="hp-list" key={topic + filter}>
          {!visible.length && <p className="nd-empty">No matches for this topic and evidence level.</p>}
          {visible.map((i) => (
            <button key={i.x + i.y + i.lag} disabled={!i.points.length} onClick={() => select(i)}>
              <span>
                {name(i.x)} → {name(i.y)}
                <small>
                  {i.lag ? "Following date" : "Same date"} · {i.points.length} pairs · {i.evidence}
                </small>
                {i.p !== null && i.adjusted !== null && (
                  <small>
                    p {probability(i.p)} · Adjusted p {probability(i.adjusted)}
                  </small>
                )}
              </span>
              <b>
                {i.r != null
                  ? "r " + signed(i.r)
                  : i.points.length >= minimumPairs
                    ? "Too little variation"
                    : i.points.length
                      ? "Need 7 pairs"
                      : "No overlap"}
              </b>
              <ChevronRight size={15} />
            </button>
          ))}
        </div>
      </section>
      <details className="hp-all">
        <summary>How patterns are selected</summary>
        <p>
          Significant requires at least 14 pairs and a two-sided Pearson p below 0.05 after Bonferroni
          correction across all measurable comparisons in this period, before filtering. Potential covers
          other estimates with |r| ≥ 0.25 or raw p below 0.05. Remaining estimates are weak. These tests
          assume independent pairs and a bivariate normal model. Repeated days, discrete outcomes and browsing
          multiple periods can make the estimates unreliable.
        </p>
        <p>
          These are exploratory comparisons. Screening many pairs can surface coincidences. Shared trends,
          illness and uneven logging can affect both measures. The arrows show the comparison order and don’t
          establish cause.
        </p>
        <p>
          Only completed dates count. We skip incomplete food totals, days with fewer than two meals or snacks
          for intake comparisons, and glucose days below 216 samples. Sleep and overnight heart readings use
          the wake date. A day with no stool or symptom observation stays blank.
        </p>
        <p>
          Cards favor stronger correlations with more pairs. The first choices need at least 14 pairs, |r| ≥
          0.20, the same direction in each chronological half, in the two group averages and after dropping
          any one pair. One exploratory nutrition comparison may appear with at least 7 pairs. Each group
          needs three or more dates. The full list includes weak results and gaps. Prior periods use the same
          rules and end the day before this period starts. They don’t affect ranking.
        </p>
      </details>
      <section className="hp-all" id="experiments">
        <h3>Suggested experiments</h3>
        {plans.length ? (
          <>
            <p>
              Choose one six-day pilot within your usual diet. Skip changes that conflict with your care plan.
              Keep other meals, activity and timing similar. Log every meal and compare the average outcome
              for each level. Repeat before drawing conclusions.
            </p>
            <div className="hp-cards">
              {plans.map(({ row, baseline, target }) => (
                <button key={row.x} className="hp-finding" onClick={() => select(row)}>
                  <span className="hp-meta">
                    Dose response · {row.points.length} pairs · r {signed(row.r!)} <ArrowUpRight size={16} />
                  </span>
                  <strong>
                    {name(row.x)} → {name(row.y)}
                  </strong>
                  <span>
                    Alternate {baseline} g and {target} g of {name(row.x).toLowerCase()} per day (+
                    {Math.round(100 * (target / baseline - 1))}%). Start at {baseline} g and log three days at
                    each level.
                  </span>
                  <span className="hp-result">
                    Record {name(row.y).toLowerCase()} {row.lag ? "the following day" : "that same day"}.
                    Higher intake tracked with {row.r! > 0 ? "higher" : "lower"} values in this period.
                  </span>
                </button>
              ))}
            </div>
          </>
        ) : (
          <p>
            No suitable dose comparison yet. Log complete meals and outcomes on at least seven paired days
            with varied intake.
          </p>
        )}
      </section>
      <FoodOutcomes items={items} select={select} />
    </section>
  );
}

function FoodOutcomes({ items, select }: { items: Finding[]; select: (q: Question) => void }) {
  const [factor, setFactor] = useState("carbs_g");
  const choices = ["carbs_g", "sugars_g", "fiber_g", "fat_g", "evening_carbs", "calories", "enzymes"];
  const matched = items.filter((i) => i.x === factor && i.lag === 1);
  if (!items.some((i) => choices.includes(i.x) && i.points.length)) return null;
  return (
    <details className="hp-all hp-next">
      <summary>What follows higher carb intake? Compare food and gut outcomes</summary>
      <div className="hp-tabs">
        {choices.map((k) => (
          <button key={k} aria-pressed={factor === k} onClick={() => setFactor(k)}>
            {name(k)}
          </button>
        ))}
      </div>
      <p>
        Each row pairs {name(factor).toLowerCase()} with that night’s sleep or the following day. The median
        depends on which dates have both readings. Select a row to see the dates.
      </p>
      <div className="nd-scroll">
        <table>
          <thead>
            <tr>
              <th>Outcome</th>
              <th>Pairs</th>
              <th>Median</th>
              <th>At or below</th>
              <th>Above</th>
              <th>r</th>
            </tr>
          </thead>
          <tbody>
            {matched.map((i) => {
              const g = i.r != null ? i.groups : undefined;
              return (
                <tr key={i.y}>
                  <td>
                    <button disabled={!i.points.length} onClick={() => select(i)}>
                      {name(i.y)}
                      {i.points.length ? " ↗" : ""}
                    </button>
                  </td>
                  <td>{i.points.length}</td>
                  {g ? (
                    <>
                      <td>{format(i.x, g.cut)}</td>
                      <td>
                        {format(i.y, g.low)} <small>({g.nLow})</small>
                      </td>
                      <td>
                        {format(i.y, g.high)} <small>({g.nHigh})</small>
                      </td>
                    </>
                  ) : (
                    <td colSpan={3}>
                      {i.points.length === 0
                        ? "No overlap"
                        : i.points.length < minimumPairs
                          ? "Need 7 pairs"
                          : i.r == null
                            ? "Too little variation"
                            : "Need 3 per group"}
                    </td>
                  )}
                  <td>{i.r != null ? signed(i.r) : "—"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </details>
  );
}

export function MealGlucose({ days, openDay }: Props) {
  const [key, setKey] = useState<"sugar" | "carbs">("sugar");
  const meals = days.flatMap((d) => d.responses ?? []);
  const points = meals.flatMap((m) => (m[key] === undefined ? [] : [{ ...m, x: m[key]!, y: m.rise }]));
  const groups = splitGroups(points);
  const check = mealCheck(points);
  const dates = new Set(points.map((p) => p.time.slice(0, 10)));
  if (!meals.length)
    return (
      <section className="nd-panel">
        <h2>Meals & glucose</h2>
        <p>
          No isolated meals with enough glucose readings in this period. Select a period with sensor data.
        </p>
      </section>
    );
  return (
    <section className="nd-panel hp-meals">
      <div className="nd-row">
        <h2>Meals & glucose</h2>
        <div className="trends-period" role="group" aria-label="Meal nutrient">
          {(["sugar", "carbs"] as const).map((k) => (
            <button key={k} aria-pressed={key === k} onClick={() => setKey(k)}>
              {k === "sugar" ? "Sugar" : "Carbs"} · {meals.filter((m) => m[k] != null).length}
            </button>
          ))}
        </div>
      </div>
      <div className="hp-split">
        <div>
          <h3>Two-hour peak minus pre-meal glucose · mg/dL</h3>
          {points.length ? (
            <>
              <div className="nd-plot">
                <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                  <ScatterChart margin={{ top: 12, right: 15, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e5e9e0" />
                    <XAxis
                      dataKey="x"
                      type="number"
                      tick={{ fontSize: 11 }}
                      tickLine={false}
                      axisLine={false}
                      unit=" g"
                    />
                    <YAxis
                      dataKey="y"
                      type="number"
                      tick={{ fontSize: 11 }}
                      tickLine={false}
                      axisLine={false}
                      width={38}
                    />
                    <Tooltip
                      content={({ active, payload }) => {
                        const m = payload?.[0]?.payload as (typeof points)[number] | undefined;
                        return active && m ? (
                          <div className="nd-tip">
                            <b>
                              {short(m.time.slice(0, 10))} · {m.time.slice(11, 16)}
                            </b>
                            {n(m.x)} g {key} · {n(m.y)} mg/dL
                          </div>
                        ) : null;
                      }}
                    />
                    <Scatter data={points} fill="#327c70" fillOpacity={0.78} isAnimationActive={false} />
                  </ScatterChart>
                </ResponsiveContainer>
              </div>
              <p>
                {points.length} meals on {dates.size} days with {key} amounts for every portion.
              </p>
              {check && (
                <p className="hp-stability">
                  <b>Meal correlation r {signed(check.r)}</b>
                  {check.consistent === null
                    ? " · Too few meals to check individual dates."
                    : check.consistent
                      ? " · The direction holds when each date is omitted in turn."
                      : " · The direction changes when a single date is omitted."}
                </p>
              )}
            </>
          ) : (
            <p className="nd-empty">No complete {key} amounts. Try the other nutrient.</p>
          )}
        </div>
        <div>
          <h3>Mean change by meal</h3>
          {groups ? (
            <>
              {[false, true].map((high) => (
                <div className="hp-meal-stat" key={String(high)}>
                  <span>
                    {high ? ">" : "≤"} {n(groups.cut)} g {key}
                    <small>{high ? groups.nHigh : groups.nLow} meals</small>
                  </span>
                  <strong>
                    {n(high ? groups.high : groups.low)} <small>mg/dL</small>
                  </strong>
                </div>
              ))}
            </>
          ) : (
            <p>Need at least three meals on each side of the median.</p>
          )}
          <p>
            Includes only meals with no other logged meal within two hours either way. Baseline uses the 20
            minutes before eating. We require two baseline readings and 16 in the next two hours with no gap
            over 15 minutes. Meals on the same day can share other influences.
          </p>
        </div>
      </div>
      <details>
        <summary>Inspect meal responses ({points.length})</summary>
        <div className="nd-scroll">
          <table>
            <thead>
              <tr>
                <th>Meal</th>
                <th>{key === "sugar" ? "Sugar" : "Carbs"}</th>
                <th>Before</th>
                <th>Peak</th>
                <th>Change</th>
                <th>Time to peak</th>
                <th>Food</th>
              </tr>
            </thead>
            <tbody>
              {points
                .slice()
                .sort((a, b) => b.rise - a.rise)
                .map((p) => (
                  <tr key={p.time}>
                    <td>
                      <button onClick={() => openDay(p.time.slice(0, 10))}>
                        {short(p.time.slice(0, 10))} {p.time.slice(11, 16)} ↗
                      </button>
                    </td>
                    <td>{n(p.x)} g</td>
                    <td>{n(p.before)}</td>
                    <td>{n(p.peak)}</td>
                    <td>{n(p.rise)}</td>
                    <td>{p.minutes} min</td>
                    <td className="hp-food">{p.label}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </details>
    </section>
  );
}

export function Coverage({ days, openDay }: Props) {
  const [selected, choose] = useState("resting_heart_rate");
  const [lag, setLag] = useState(1);
  const daysByName = new Map<string, Map<string, string>>();
  for (const d of days)
    for (const { name, status } of d.peptides ?? []) {
      if (!daysByName.has(name)) daysByName.set(name, new Map());
      const events = daysByName.get(name)!;
      if (events.get(d.day) !== "taken") events.set(d.day, status);
    }
  const byDate = new Map(days.map((d) => [d.day, d]));
  const outcomes = [
    "resting_heart_rate",
    "apple_rhr",
    "bedtime",
    "sleep_duration",
    "hrv",
    "glucose",
    "exercise_minutes",
    "workout_minutes",
    "strain",
    "severity",
    "atypical",
    "stools",
    "blood",
    "red",
  ];
  return (
    <section className="nd-panel">
      <h2>Gut, training & peptide log</h2>
      <div className="hp-split">
        <div>
          <h3>Days with readings</h3>
          {[
            "sugars_g",
            "glucose",
            "sleep_duration",
            "exercise_minutes",
            "workout_minutes",
            "strain",
            "resting_heart_rate",
            "apple_rhr",
            "severity",
            "atypical",
            "blood",
            "red",
          ].map((k) => {
            const list = days.filter((d) => d.values[k] != null),
              binary = ["blood", "red"].includes(k);
            return (
              <div className="hp-count" key={k}>
                <span>{name(k)}</span>
                <i>
                  <i style={{ width: (list.length / days.length) * 100 + "%" }} />
                </i>
                <b>{list.length}</b>
                {binary && <small>{list.filter((d) => d.values[k] === 1).length} flagged days</small>}
              </div>
            );
          })}
          <p>
            WHOOP strain is a score. Workout minutes count logged activities only. No workout record leaves
            a gap. Sugar includes partial amounts. Bristol percentages use rated movements only. Journal
            flags and Throne visible red are separate observations. Neither measures blood volume or
            confirms bleeding.
          </p>
          <details>
            <summary>Inspect gut observations</summary>
            <div className="nd-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Day</th>
                    <th>Rated</th>
                    <th>1–2</th>
                    <th>6–7</th>
                    <th>Possible blood</th>
                    <th>Visible red</th>
                  </tr>
                </thead>
                <tbody>
                  {days
                    .filter((d) => d.values.stools)
                    .reverse()
                    .map(({ day, values: v }) => (
                      <tr key={day}>
                        <td>
                          <button onClick={() => openDay(day)}>{short(day)} ↗</button>
                        </td>
                        <td>{v.rated ?? "—"}</td>
                        {["hard", "loose"].map((k) => (
                          <td key={k}>{v[k] == null ? "—" : n(v[k]) + "%"}</td>
                        ))}
                        {["blood", "red"].map((k) => (
                          <td key={k}>{v[k] == null ? "—" : v[k] === 1 ? "Flag" : "No flag"}</td>
                        ))}
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </details>
        </div>
        <div>
          <h3>Peptide use & outcomes</h3>
          <div className="hp-controls">
            <select aria-label="Peptide outcome" value={selected} onChange={(e) => choose(e.target.value)}>
              {outcomes.map((k) => (
                <option key={k} value={k}>
                  {name(k)}
                </option>
              ))}
            </select>
            <select
              aria-label="Peptide timing"
              value={lag}
              onChange={(e) => setLag(Number(e.target.value))}
            >
              <option value={0}>Same date</option>
              <option value={1}>Next day</option>
              <option value={2}>2 days later</option>
            </select>
          </div>
          {!daysByName.size && <p>No taken or explicitly skipped peptides in this period.</p>}
          {[...daysByName].map(([product, events]) => {
            const rows = [...events].map(([day, status]) => ({
              day,
              status,
              result: byDate.get(shiftCalendarDay(day, lag))?.values[selected],
            }));
            const group = (status: string) =>
              numbers(rows.filter((r) => r.status === status).map((r) => r.result));
            const taken = group("taken"),
              skipped = group("skipped");
            return (
              <div key={product} className="hp-peptide">
                <b>{product}</b>
                <p>
                  {rows.filter((r) => r.status === "taken").length} taken days ·{" "}
                  {rows.filter((r) => r.status === "skipped").length} skipped days
                </p>
                <div className="hp-events">
                  {rows.map((r) => (
                    <button key={r.day} onClick={() => openDay(r.day)}>
                      {short(r.day)}
                      {r.status === "skipped" ? " · skipped" : ""}
                      <b>{r.result == null ? "—" : format(selected, r.result)}</b>
                    </button>
                  ))}
                </div>
                <p>
                  {taken.length >= 5 && skipped.length >= 5
                    ? `Taken ${format(selected, mean(taken)!)} (n=${taken.length}) · Skipped ${format(selected, mean(skipped)!)} (n=${skipped.length})`
                    : "Need five matched days in each group to compare."}
                </p>
              </div>
            );
          })}
          <p>
            Only explicit taken and skipped records count. Confirmed aliases share a group. Dashes mean the
            outcome is missing. Multiple products on the same day make their effects hard to separate.
            Same-date readings may precede a dose.
          </p>
        </div>
      </div>
    </section>
  );
}
