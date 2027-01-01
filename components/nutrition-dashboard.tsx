"use client";

import { useEffect, useState } from "react";
import { ArrowUpRight, ChevronLeft, ChevronRight, Download } from "lucide-react";
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { whoopMetrics } from "@/lib/connected-trends.mts";
import { whoopSignals } from "@/lib/health-signals";
import { clientApi } from "@/lib/client-api";
import {
  colors,
  compare,
  foodPatterns,
  macroMix,
  mean,
  metricByKey,
  metrics,
  minimumPairs,
  numbers,
  timeline,
  type DashboardDay,
  type Macro,
  type Metric,
} from "@/lib/dashboard";
import { dateKey, type JournalEntry } from "@/lib/journal";
import { shiftCalendarDay } from "@/lib/journal-trends";
import { macroKeys } from "@/lib/meal";
import { MacroBars } from "./macro-bars";
import "./nutrition-dashboard.css";
import { Discover, Coverage, MealGlucose } from "./health-patterns";
import { LabHistory } from "./lab-history";
import { changeCheck, screenDays, patterns, withinWeekday, type Question } from "@/lib/patterns";
import { StrategyOverview } from "./strategy-overview";
import { StrategyView } from "./strategy";
import { Sensitivities } from "./sensitivities";
import { NutrientExplorer } from "./nutrient-explorer";
import { BodyTrends } from "./body-trends";
import { type Section, type Save } from "./strategy-shared";
import { type Strategy } from "@/lib/strategy-schema";
import { withBody } from "@/lib/strategy";
import "./strategy.css";
import { clockLabel } from "@/lib/health-signals";

const dateFormat = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "short", day: "numeric" });
const label = (d: string) => dateFormat.format(new Date(d + "T12:00Z"));
const decimal = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 });
const fmt = (n?: number) =>
  n === undefined
    ? "—"
    : n !== 0 && Math.abs(n) < 0.1
      ? String(Number(n.toPrecision(2)))
      : decimal.format(n);
const signed = (r: number) => (r > 0 ? "+" + r.toFixed(2) : r.toFixed(2));
const display = (key: string, v?: number) =>
  v === undefined ? "—" : key === "bedtime" ? clockLabel(v) : fmt(v);
const tick = { fontSize: 11, fill: "#647468" };
type OpenDay = (day: string) => void;
type WindowProps = { days: DashboardDay[]; available: Metric[]; openDay: OpenDay };

function MetricPicker({
  options,
  value,
  onChange,
  name,
}: {
  options: Metric[];
  value: string;
  onChange: (key: string) => void;
  name: string;
}) {
  return (
    <select aria-label={name} value={value} onChange={(e) => onChange(e.target.value)}>
      {Array.from(new Set(options.map((m) => m.group))).map((group) => (
        <optgroup key={group} label={group}>
          {options
            .filter((m) => m.group === group)
            .map((m) => (
              <option key={m.key} value={m.key}>
                {m.label} ({m.unit})
              </option>
            ))}
        </optgroup>
      ))}
    </select>
  );
}

function MacroMix({ days }: { days: DashboardDay[] }) {
  const { count, shares } = macroMix(days);
  return (
    <section className="nd-panel nd-mix">
      <h2>Macro split</h2>
      {shares.length ? (
        <>
          <div className="nd-ring-wrap">
            <svg viewBox="0 0 120 120" aria-hidden="true">
              {shares.map(({ key, percent }, i) => (
                <circle
                  key={key}
                  cx="60"
                  cy="60"
                  r="50"
                  pathLength="100"
                  fill="none"
                  stroke={colors[key]}
                  strokeWidth="14"
                  strokeDasharray={`${percent} ${100 - percent}`}
                  strokeDashoffset={-shares.slice(0, i).reduce((n, s) => n + s.percent, 0)}
                  transform="rotate(-90 60 60)"
                />
              ))}
              <text x="60" y="61" textAnchor="middle" fontSize="24" fill="currentColor">
                {count}
              </text>
              <text x="60" y="76" textAnchor="middle" fontSize="10" fill="#647468">
                {count === 1 ? "day" : "days"}
              </text>
            </svg>
            <div>
              {shares.map(({ key, percent }) => (
                <div className="nd-share" key={key}>
                  <i style={{ background: colors[key] }} />
                  {metricByKey[key].label}
                  <b>{fmt(percent)}%</b>
                </div>
              ))}
            </div>
          </div>
          <p>
            Estimated calorie share using 4 kcal/g for protein and carbs, 9 for fat. Only days with all
            three in every logged food portion.
          </p>
        </>
      ) : (
        <p className="nd-empty">
          To see a split, record protein, carbs and fat for all food portions on at least one day.
        </p>
      )}
    </section>
  );
}

function TrendChart({
  history,
  days,
  available,
  openDay,
  metric,
  choose,
}: WindowProps & { history: DashboardDay[]; metric: string; choose: (key: string) => void }) {
  const { label: name, unit } = metricByKey[metric];
  const data = timeline(history, metric).slice(-days.length);
  const values = numbers(data.map((d) => d.value));
  const axisWidth = 44,
    rightMargin = 8;
  const color = colors[metric as Macro] ?? "#397763";
  return (
    <section className="nd-panel nd-trend">
      <div className="nd-row">
        <h2>Daily trend</h2>
        <MetricPicker name="Trend metric" options={available} value={metric} onChange={choose} />
      </div>
      {values.length ? (
        <>
          <div className="nd-legend">
            <span>
              <i style={{ background: color }} />
              {name} · {unit}
            </span>
            <span>
              <i />
              7-day average
            </span>
          </div>
          <div
            className="nd-plot"
            onClick={(event) => {
              // Each date occupies one band. Touch input can arrive before a tooltip activates.
              const rect = event.currentTarget.getBoundingClientRect();
              const x = event.clientX - rect.left - axisWidth;
              const fraction = x / (rect.width - axisWidth - rightMargin);
              const row = data[Math.floor(fraction * data.length)];
              if (row) openDay(row.day);
            }}
          >
            <ResponsiveContainer width="100%" height="100%" minWidth={0}>
              <ComposedChart data={data} margin={{ left: 0, right: rightMargin, top: 6, bottom: 0 }}>
                <CartesianGrid vertical={false} stroke="#e5e9e0" strokeDasharray="3 3" />
                <XAxis
                  dataKey="day"
                  tickFormatter={label}
                  tick={tick}
                  axisLine={false}
                  tickLine={false}
                  minTickGap={22}
                />
                <YAxis
                  tick={tick}
                  width={axisWidth}
                  axisLine={false}
                  tickLine={false}
                  tickCount={5}
                  tickFormatter={fmt}
                />
                <Tooltip
                  cursor={{ fill: "#526d5a0b" }}
                  content={({ active, payload }) => {
                    const point = payload?.[0]?.payload as (typeof data)[number] | undefined;
                    return active && point ? (
                      <div className="nd-tip">
                        <b>{label(point.day)}</b>
                        {name} · {fmt(point.value)} {unit}
                        {point.rolling !== undefined && (
                          <span>
                            Avg · {fmt(point.rolling)} {unit} ({point.coverage}/7 days)
                          </span>
                        )}
                      </div>
                    ) : null;
                  }}
                />
                <Bar
                  dataKey="value"
                  fill={color}
                  fillOpacity={0.72}
                  maxBarSize={37}
                  radius={[3, 3, 0, 0]}
                  isAnimationActive={false}
                />
                <Line
                  dataKey="rolling"
                  type="linear"
                  connectNulls={false}
                  dot={{ r: 2, fill: "#253f38", strokeWidth: 0 }}
                  stroke="#253f38"
                  strokeWidth={2.2}
                  isAnimationActive={false}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
          <p>
            Avg{" "}
            <b>
              {fmt(mean(values))} {unit}
            </b>{" "}
            · Range {fmt(Math.min(...values))}–{fmt(Math.max(...values))} · {values.length}/{days.length}{" "}
            days. Tap a day to open it.
          </p>
        </>
      ) : (
        <p className="nd-empty">No {name.toLowerCase()} recorded in this period.</p>
      )}
    </section>
  );
}

function Relationships({
  days,
  available,
  openDay,
  initial,
  previous,
}: WindowProps & { initial?: Question; previous: DashboardDay[] }) {
  const [screened, setScreened] = useState(true);
  const source = screened ? screenDays(days) : days;
  const [xChoice, setX] = useState(initial?.x ?? "");
  const [yChoice, setY] = useState(initial?.y ?? "");
  const [lag, setLag] = useState(initial?.lag ?? 0);
  const [excludeIncomplete, limit] = useState(true);
  const options = available.filter((m) => days.some((d) => d.values[m.key] !== undefined));
  if (options.length < 2)
    return (
      <section className="nd-panel">
        <h2>Correlations</h2>
        <p>
          Record two different measures to compare them here. A correlation needs at least {minimumPairs}{" "}
          paired days.
        </p>
      </section>
    );
  const x = options.find((m) => m.key === xChoice) ?? options[0];
  const outcomes = options.filter((m) => m.key !== x.key);
  const y =
    outcomes.find((m) => m.key === yChoice) ?? outcomes.find((m) => m.group !== x.group) ?? outcomes[0];
  const { points, r } = compare(source, x.key, y.key, lag, excludeIncomplete);
  const adjusted = withinWeekday(points);
  const change = lag && r != null ? changeCheck(source, points, y.key, excludeIncomplete) : null;
  const earlier = compare(screened ? screenDays(previous) : previous, x.key, y.key, lag, excludeIncomplete);
  const factors = [
    x.key,
    ...options
      .filter(
        (m) =>
          m.key !== x.key &&
          m.key !== y.key &&
          m.group !== y.group &&
          m.key !== "glucose_samples" &&
          m.key !== "rated",
      )
      .map((m) => ({ key: m.key, result: compare(source, m.key, y.key, lag, excludeIncomplete) }))
      .filter(
        (f) =>
          f.result.r != null &&
          [
            "sleep_duration",
            "strain",
            "bedtime",
            "carbs_g",
            "exercise_minutes",
            "workout_minutes",
            "glucose",
            "fiber_g",
            "sugars_g",
            "severity",
            "resting_heart_rate",
            "fat_g",
            "atypical",
          ].includes(f.key),
      )
      .sort((a, b) => b.result.points.length - a.result.points.length)
      .slice(0, 6)
      .map((f) => f.key),
  ];
  return (
    <section className="nd-panel nd-relations">
      <div className="nd-row">
        <h2>Correlations</h2>
        <div className="trends-period" role="group" aria-label="Compare timing">
          {["Same day", "Next day", "2 days later"].map((t, i) => (
            <button
              key={t}
              aria-pressed={lag === i}
              onClick={() => {
                setY(y.key);
                setLag(i);
              }}
            >
              {t}
            </button>
          ))}
        </div>
      </div>
      <div className="nd-selects">
        <label>
          First measure
          <MetricPicker
            name="First measure"
            options={options}
            value={x.key}
            onChange={(key) => {
              setY(key === y.key ? x.key : y.key);
              setX(key);
            }}
          />
        </label>
        <label>
          {["Same day", "Following day", "Two days later"][lag]}
          <MetricPicker name="Second measure" options={outcomes} value={y.key} onChange={setY} />
        </label>
      </div>
      <details className="nd-note">
        <summary>WHOOP data coverage</summary>
        <p>
          Both menus show measures with readings in this period. Sleep uses the wake date. Choose Next day
          to compare food with that night’s sleep.
        </p>
        {[...whoopSignals, ...whoopMetrics].map(([key, label]) => {
          const count = days.filter((day) => day.values[key] !== undefined).length;
          return (
            <div key={key}>
              {label} · {count ? `${count} of ${days.length} days` : "No readings"}
            </div>
          );
        })}
      </details>
      <label className="nd-complete">
        <input type="checkbox" checked={screened} onChange={(e) => setScreened(e.target.checked)} /> Only
        completed dates with enough food and sensor coverage
      </label>
      {days.some((d) => d.incomplete.length > 0) && (
        <label className="nd-complete">
          <input
            type="checkbox"
            checked={excludeIncomplete}
            onChange={(e) => {
              setY(y.key);
              limit(e.target.checked);
            }}
          />
          Skip nutrient subtotals with missing food amounts
        </label>
      )}
      <div className="nd-compare">
        <div>
          <div className="nd-stat">
            <strong>{r === null ? "r —" : "r " + signed(r)}</strong>
            <span>
              {points.length} paired {points.length === 1 ? "day" : "days"} ·{" "}
              {r === null
                ? points.length < minimumPairs
                  ? "Need at least 7"
                  : ["red", "blood"].some((k) => k === x.key || k === y.key)
                    ? "Need 3 flagged and 3 unflagged days plus variation"
                    : "One measure is constant"
                : Math.abs(r) < 0.2
                  ? "Little linear association"
                  : r > 0
                    ? "Positive association"
                    : "Negative association"}
            </span>
          </div>
          {adjusted && r != null && (
            <p className="hp-weekday">
              Within the same weekday <b>r {signed(adjusted.r)}</b> · {adjusted.n} pairs. Both measures are
              centered on their weekday averages.
            </p>
          )}
          {change && (
            <p className="hp-weekday">
              {x.label} vs. change in {y.label.toLowerCase()} from the first date ·{" "}
              <b>r {signed(change.r)}</b> · {change.n} pairs
            </p>
          )}
          {previous.length === days.length && (
            <p className="hp-weekday">
              Previous {days.length} days · {label(previous[0].day)} – {label(previous.at(-1)!.day)} ·{" "}
              <b>{earlier.r === null ? "No estimate" : "r " + signed(earlier.r)}</b> ·{" "}
              {earlier.points.length} pairs
            </p>
          )}
          {points.length ? (
            <>
              <div className="nd-axis">
                {y.label} ({y.unit})
              </div>
              <div className="nd-plot">
                <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                  <ScatterChart margin={{ right: 18, top: 10, bottom: 2 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e5e9e0" />
                    <XAxis
                      dataKey="x"
                      name={x.label}
                      type="number"
                      domain={["auto", "auto"]}
                      axisLine={false}
                      tickLine={false}
                      tick={tick}
                      tickFormatter={fmt}
                    />
                    <YAxis
                      dataKey="y"
                      name={y.label}
                      type="number"
                      domain={["auto", "auto"]}
                      width={44}
                      axisLine={false}
                      tickLine={false}
                      tick={tick}
                      tickFormatter={fmt}
                    />
                    <Tooltip
                      cursor={{ strokeDasharray: "3 3" }}
                      content={({ active, payload }) => {
                        const point = payload?.[0]?.payload as (typeof points)[number] | undefined;
                        return active && point ? (
                          <div className="nd-tip">
                            <b>
                              {label(point.day)}
                              {lag > 0 && " → " + label(point.end)}
                            </b>
                            <span>
                              {x.label} · {fmt(point.x)} {x.unit}
                            </span>
                            <span>
                              {y.label} · {fmt(point.y)} {y.unit}
                            </span>
                          </div>
                        ) : null;
                      }}
                    />
                    <Scatter
                      data={points}
                      fill="#357962"
                      fillOpacity={0.68}
                      isAnimationActive={false}
                      line={r === null ? false : { stroke: "#ae5e38", strokeWidth: 2 }}
                      lineType="fitting"
                    />
                  </ScatterChart>
                </ResponsiveContainer>
              </div>
              <div className="nd-axis nd-x">
                {x.label} ({x.unit})
              </div>
            </>
          ) : (
            <p className="nd-empty">No matching dates. Try a wider window or a different timing.</p>
          )}
        </div>
        <div className="nd-factors">
          <h3>Compared with {y.label.toLowerCase()}</h3>
          <p>Choose a row to inspect the points.</p>
          {factors.map((key) => {
            const result = compare(source, key, y.key, lag, excludeIncomplete);
            const v = result.r ?? 0;
            return (
              <button
                key={key}
                aria-pressed={key === x.key}
                onClick={() => {
                  setX(key);
                  setY(y.key);
                }}
              >
                <span>{metricByKey[key].label}</span>
                <span className="nd-track">
                  <i
                    style={{
                      width: Math.abs(v) * 50 + "%",
                      left: Math.min(50, 50 + v * 50) + "%",
                      background: v < 0 ? "#b76942" : "#377661",
                    }}
                  />
                </span>
                <b>{result.r === null ? "—" : signed(v)}</b>
                <small>n={result.points.length}</small>
              </button>
            );
          })}
        </div>
      </div>
      <p>
        Sleep start is shown in minutes relative to midnight on the wake date. Negative values mean the
        night before. Pearson’s r runs from −1 to +1. Each dot pairs two recorded values. Gaps are skipped.
        Small samples, partial logs and shared trends can distort a correlation. It doesn’t establish cause.
      </p>
      {points.length > 0 && (
        <details>
          <summary>Inspect paired days ({points.length})</summary>
          <div className="nd-scroll">
            <table>
              <thead>
                <tr>
                  <th>First date</th>
                  <th>
                    {x.label} ({x.key === "bedtime" ? "clock" : x.unit})
                  </th>
                  <th>Second date</th>
                  <th>
                    {y.label} ({y.key === "bedtime" ? "clock" : y.unit})
                  </th>
                </tr>
              </thead>
              <tbody>
                {points
                  .slice()
                  .reverse()
                  .map((p) => (
                    <tr key={p.day}>
                      <td>
                        <DayLink day={p.day} openDay={openDay} />
                      </td>
                      <td>{display(x.key, p.x)}</td>
                      <td>
                        <DayLink day={p.end} openDay={openDay} />
                      </td>
                      <td>{display(y.key, p.y)}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </details>
      )}
    </section>
  );
}

function FoodPatterns({ days }: { days: DashboardDay[] }) {
  const [metric, setMetric] = useState<Macro>("calories");
  const { foods, sum, weekdays } = foodPatterns(days, metric);
  const peak = Math.max(1, ...numbers(weekdays.map((w) => w.avg)));
  const { unit, label: name } = metricByKey[metric];
  return (
    <section className="nd-panel">
      <div className="nd-row">
        <h2>Eating patterns</h2>
        <MetricPicker
          name="Eating patterns metric"
          options={macroKeys.map((k) => metricByKey[k])}
          value={metric}
          onChange={(k) => setMetric(k as Macro)}
        />
      </div>
      <div className="nd-patterns">
        <div>
          <h3>Average by weekday</h3>
          <p>
            {name} ({unit}) · Days logged below each bar
          </p>
          <div className="nd-weekdays">
            {weekdays.map(({ avg, count }, i) => (
              <div key={i}>
                <b>{avg === undefined ? "—" : Math.round(avg).toLocaleString("en-US")}</b>
                <div>
                  <i
                    style={{
                      height: avg === undefined ? 0 : Math.max(2, (avg / peak) * 100) + "%",
                      background: colors[metric],
                    }}
                  />
                </div>
                <span>{["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"][i]}</span>
                <small>n={count}</small>
              </div>
            ))}
          </div>
        </div>
        <div>
          <h3>Top foods</h3>
          <p>
            Share of {fmt(sum)} {unit} from logged food
          </p>
          {foods.length ? (
            foods.map((food) => (
              <div key={food.name} className="nd-food">
                <div>
                  <span title={food.name}>{food.name}</span>
                  <b>
                    {fmt(food.total)} {unit}
                  </b>
                  <small>{fmt((100 * food.total) / sum)}%</small>
                </div>
                <div>
                  <i style={{ width: (100 * food.total) / sum + "%", background: colors[metric] }} />
                </div>
              </div>
            ))
          ) : (
            <p className="nd-empty">No food portions with {name.toLowerCase()} recorded.</p>
          )}
        </div>
      </div>
    </section>
  );
}

function DayLink({ day, openDay }: { day: string; openDay: OpenDay }) {
  return (
    <button aria-label={"Open " + day} onClick={() => openDay(day)}>
      {label(day)}
      <ArrowUpRight size={12} />
    </button>
  );
}

function DailyData({ days, available, openDay }: WindowProps) {
  function download() {
    const csv = [
      ["Date", ...available.map((m) => `"${m.label} (${m.unit})"`), "Incomplete nutrient fields"],
      ...days.map((d) => [d.day, ...available.map((m) => d.values[m.key]), d.incomplete.join(" | ")]),
    ]
      .map((row) => row.join(","))
      .join("\r\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `digest-${days[0].day}-${days.at(-1)!.day}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }
  return (
    <section className="nd-panel">
      <div className="nd-row">
        <h2>Daily data</h2>
        <button className="btn secondary" onClick={download}>
          <Download size={15} />
          Save CSV
        </button>
      </div>
      <p>Open a date in Journal. An asterisk marks a subtotal with missing food amounts.</p>
      <div className="nd-scroll">
        <table>
          <thead>
            <tr>
              <th>Date</th>
              {available.map((m) => (
                <th key={m.key}>
                  {m.label}
                  <small>{m.key === "bedtime" ? "clock" : m.unit}</small>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {days
              .slice()
              .reverse()
              .map((d) => (
                <tr key={d.day}>
                  <td>
                    <DayLink day={d.day} openDay={openDay} />
                  </td>
                  {available.map((m) => (
                    <td key={m.key}>
                      {display(m.key, d.values[m.key])}
                      {d.incomplete.includes(m.key) ? "*" : ""}
                    </td>
                  ))}
                </tr>
              ))}
          </tbody>
        </table>
      </div>
      <details>
        <summary>How the charts count each day</summary>
        <p>
          Dates use the journal time zone. Today may be partial. Nutrition includes saved portions of
          confirmed and partially eaten meals plus quantified supplements taken. Estimates use the central
          value. Unknown amounts are omitted, so logged totals can be low.
        </p>
        <p>
          Each average uses only recorded days. The trailing line needs at least three readings in seven
          days, including a reading on the plotted date. It can include dates before the selected period.
        </p>
        <p>
          Only confirmed enzyme counts on eaten meals are included. Linked Throne and journal movements
          count once. No entry leaves a gap. Peak symptom is the highest rating that day, including
          FoodMarble scores. Check-ins and repeated measurements are averaged by day. Forecasts use daily
          peaks.
        </p>
      </details>
    </section>
  );
}

function DashboardContent({
  history,
  prior,
  period,
  openDay,
}: {
  history: DashboardDay[];
  prior: DashboardDay[];
  period: number;
  openDay: OpenDay;
}) {
  const [selection, choose] = useState("");
  const days = history.slice(-period);
  const extended = [...prior, ...history];
  const previous = extended.slice(-period * 2, -period);
  const available = metrics.filter(
    (m) => m.key in colors || days.some((d) => d.values[m.key] !== undefined),
  );
  const selected = available.some((m) => m.key === selection)
    ? selection
    : (available.find((m) => days.some((d) => d.values[m.key] !== undefined))?.key ?? "calories");
  const props = { days, available, openDay };
  const [inspection, inspect] = useState<Question>();
  const [revision, reselect] = useState(0);
  const results = patterns(days);
  const question = inspection ?? results.find((p) => p.r != null);
  function go(id: string) {
    document.getElementById(id)?.scrollIntoView({ block: "start" });
  }
  return (
    <>
      <nav className="hp-nav" aria-label="Dashboard sections">
        {[
          ["compare", "Correlations"],
          ["meals", "Sugar & glucose"],
          ["signals", "Gut & peptides"],
          ["lab-section", "Lab history"],
          ["macros", "Nutrition"],
          ["values", "Daily data"],
        ].map(([id, title]) => (
          <button key={id} onClick={() => go(id)}>
            {title}
          </button>
        ))}
      </nav>
      <Discover
        items={results}
        previous={previous.length === period ? previous : []}
        select={(q) => {
          reselect((i) => i + 1);
          inspect({ x: q.x, y: q.y, lag: q.lag, topic: q.topic });
          requestAnimationFrame(() => go("compare"));
        }}
      />
      <div id="compare">
        <Relationships {...props} previous={previous} key={revision + "-" + period} initial={question} />
      </div>
      <div id="meals">
        <MealGlucose {...props} />
      </div>
      <div id="signals">
        <Coverage {...props} />
      </div>
      <LabHistory history={extended} />
      <div className="nd-cards" id="macros">
        {macroKeys.map((key) => {
          const { label: name, unit } = metricByKey[key];
          const trend = days.map((d) => d.values[key]);
          const values = numbers(trend);
          return (
            <button
              key={key}
              aria-pressed={selected === key}
              onClick={() => choose(key)}
              style={{ borderColor: selected === key ? colors[key] : undefined }}
            >
              <span>
                <i style={{ background: colors[key] }} />
                {name}
              </span>
              <strong>
                {fmt(mean(values))} <small>{unit}</small>
              </strong>
              <MacroBars metric={key} values={trend} />
              <small>
                {values.length}/{period} days
              </small>
            </button>
          );
        })}
      </div>
      <p className="nd-note">
        Daily averages from logged amounts, including estimates. Gray marks indicate gaps. Today may be
        partial.
      </p>
      <div className="nd-charts">
        <TrendChart {...props} history={history} metric={selected} choose={choose} />
        <MacroMix days={days} />
      </div>

      <FoodPatterns days={days} />
      <div id="values">
        <DailyData {...props} />
      </div>
    </>
  );
}

export function NutritionDashboard({
  section,
  go,
  strategy,
  save,
  initialEnd,
  refresh,
  openDay,
}: {
  section: Section;
  go: (s: Section) => void;
  strategy: Strategy;
  save: Save;
  initialEnd: string;
  refresh: JournalEntry[];
  openDay: OpenDay;
}) {
  const today = dateKey(),
    min = "2020-04-01";
  const [end, setEnd] = useState(initialEnd >= min && initialEnd <= today ? initialEnd : today);
  const [period, setPeriod] = useState(90);
  const [lastActivity, setActivity] = useState<string | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    clientApi<{ day: string | null }>("/api/dashboard?activity=latest", { signal: controller.signal })
      .then((r) => {
        if (!controller.signal.aborted) setActivity(r.day);
      })
      .catch(() => {});
    return () => controller.abort();
  }, [refresh]);
  const [retry, setRetry] = useState(0);
  const [data, setData] = useState<{ end: string; history?: DashboardDay[]; error?: boolean }>();
  const [earlier, setEarlier] = useState<{ end: string; history: DashboardDay[] }>();
  useEffect(() => {
    const prior = shiftCalendarDay(end, -90);
    if (prior < min) return;
    const controller = new AbortController();
    clientApi<DashboardDay[]>("/api/dashboard?end=" + prior, { signal: controller.signal })
      .then((history) => {
        if (!controller.signal.aborted) setEarlier({ end, history });
      })
      .catch(() => {
        if (!controller.signal.aborted) setEarlier({ end, history: [] });
      });
    return () => controller.abort();
  }, [end, min, refresh, retry]);
  useEffect(() => {
    const controller = new AbortController();
    clientApi<DashboardDay[]>("/api/dashboard?end=" + end, { signal: controller.signal })
      .then((history) => {
        if (!controller.signal.aborted) setData({ end, history });
      })
      .catch(() => {
        if (!controller.signal.aborted) setData({ end, error: true });
      });
    return () => controller.abort();
  }, [end, refresh, retry]);
  const current = data?.end === end && data.history ? withBody(data.history, strategy) : [];
  const prior = earlier?.end === end ? withBody(earlier.history, strategy) : [];
  const props = {
    days: current.slice(-period),
    history: [...prior, ...current],
    strategy,
    save,
    openDay,
    go,
    today,
    end,
  };
  return (
    <section className="nutrition-dashboard" aria-label="Nutrition dashboard">
      <header className="nd-row">
        <div>
          <span className="eyebrow">INSIGHTS · JOURNAL</span>
          <h1>Health & nutrition</h1>
        </div>
        <div className="trends-period" role="group" aria-label="Nutrition period">
          {[7, 30, 90].map((n) => (
            <button key={n} aria-pressed={period === n} onClick={() => setPeriod(n)}>
              {n} days
            </button>
          ))}
        </div>
      </header>
      <nav className="st-nav" aria-label="Insight views">
        {(["Overview", "Strategy", "Sensitivities", "Nutrients", "Body"] as const).map((name) => (
          <button key={name} aria-pressed={section === name} onClick={() => go(name)}>
            {name}
          </button>
        ))}
      </nav>
      <div className="plot-dates">
        <button
          aria-label="Previous nutrition period"
          disabled={shiftCalendarDay(end, -period) < min}
          onClick={() => setEnd(shiftCalendarDay(end, -period))}
        >
          <ChevronLeft size={16} />
        </button>
        {label(shiftCalendarDay(end, 1 - period))} –{" "}
        <input
          aria-label="Nutrition end date"
          type="date"
          value={end}
          min={min}
          max={today}
          onChange={(e) => {
            if (e.target.validity.valid && e.target.value) setEnd(e.target.value);
          }}
        />
        <button
          aria-label="Next nutrition period"
          disabled={end >= today}
          onClick={() => setEnd([today, shiftCalendarDay(end, period)].sort()[0])}
        >
          <ChevronRight size={16} />
        </button>
        {lastActivity && lastActivity !== end && (
          <button
            className="text-btn"
            onClick={() => {
              setPeriod(90);
              setEnd(lastActivity);
            }}
          >
            Latest exercise window · {label(lastActivity)}
          </button>
        )}
        {end !== today && (
          <button className="text-btn" onClick={() => setEnd(today)}>
            Latest
          </button>
        )}
      </div>
      {data?.end !== end ? (
        <p role="status">Loading daily totals…</p>
      ) : data.error ? (
        <p role="alert">
          Couldn’t load the dashboard.{" "}
          <button className="text-btn" onClick={() => setRetry((n) => n + 1)}>
            Retry
          </button>
        </p>
      ) : section === "Strategy" ? (
        <StrategyView {...props} />
      ) : section === "Sensitivities" ? (
        <Sensitivities {...props} />
      ) : section === "Nutrients" ? (
        <NutrientExplorer {...props} />
      ) : section === "Body" ? (
        <BodyTrends {...props} />
      ) : (
        <>
          <StrategyOverview {...props} />
          <DashboardContent history={current} prior={prior} period={period} openDay={openDay} />
        </>
      )}
    </section>
  );
}
