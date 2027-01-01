"use client";
import { ProgressPhotos } from "./progress-photos";
import { useState } from "react";
import { bodyFields, type BodyKey } from "@/lib/strategy-schema";
import { factor, planFor, smoothed, weightRate } from "@/lib/strategy";
import { HistoryChart, label, Meter, num, SaveButton, signed, type StrategyProps } from "./strategy-shared";
const fields = Object.keys(bodyFields) as BodyKey[];
export function BodyTrends(props: StrategyProps) {
  const { days, history, strategy, save, end, today, openDay } = props;
  const [key, set] = useState<BodyKey>("weight");
  const [day, choose] = useState(end);
  const [input, edit] = useState<Partial<Record<BodyKey, string>>>({});
  const unit = (k: BodyKey) =>
    strategy.unit === "lb"
      ? k === "weight"
        ? "lb"
        : k === "body_fat_percentage"
          ? "%"
          : "in"
      : bodyFields[k][1];
  const scale = (k: BodyKey) => (unit(k) === "lb" ? factor("lb") : unit(k) === "in" ? 1 / 2.54 : 1);
  const series = smoothed(history, key)
    .slice(-days.length)
    .map((r) => ({
      day: r.day,
      observed: r.observed != null ? r.observed * scale(key) : undefined,
      trend: r.trend != null ? r.trend * scale(key) : undefined,
    }));
  const latest = series.findLast((d) => d.observed != null);
  const first = series.find((d) => d.observed != null);
  const trend = series.findLast((d) => d.trend != null);
  const plan = planFor(strategy.plans, end);
  const rate = weightRate(history.slice(-28));
  const goal = plan?.goalKg != null && key === "weight" ? plan.goalKg * scale(key) : undefined;
  const start = plan?.startKg != null ? plan.startKg * scale(key) : undefined;
  const current = trend?.trend;
  const manual = strategy.body[day] ?? {};
  async function store() {
    const values = { ...manual };
    for (const k of fields) {
      const value = input[k];
      if (value === undefined) continue;
      if (value === "") delete values[k];
      else {
        const n = +value / scale(k);
        if (!Number.isFinite(n) || n <= 0 || n > 1000 || (k === "body_fat_percentage" && n > 100))
          throw new Error("Check " + bodyFields[k][0] + " and its units.");
        values[k] = n;
      }
    }
    const body = { ...strategy.body };
    if (Object.keys(values).length) body[day] = values;
    else delete body[day];
    await save({ ...strategy, body });
    edit({});
  }
  return (
    <>
      <section className="nd-panel">
        <div className="nd-row">
          <h2>Body measurements</h2>
          <select
            aria-label="Body measurement"
            value={key}
            onChange={(e) => set(e.target.value as BodyKey)}
          >
            {fields.map((k) => (
              <option key={k} value={k}>
                {bodyFields[k][0]}
              </option>
            ))}
          </select>
        </div>
        <div className="st-summary">
          <div>
            Latest {latest && "· " + label(latest.day)}
            <strong>
              {num(latest?.observed, 2)} {unit(key)}
            </strong>
          </div>
          <div>
            7-day average
            <strong>
              {num(current, 2)} {unit(key)}
            </strong>
          </div>
          <div>
            First to last
            <strong>
              {latest && first && latest.day !== first.day
                ? signed(latest.observed! - first.observed!, 2)
                : "—"}{" "}
              {unit(key)}
            </strong>
          </div>
        </div>
        <HistoryChart data={series} openDay={openDay} units={unit(key)} goal={goal} />
        <p>
          Dots are daily readings. The line averages at least 3 days in a trailing week. Manual values take
          priority over synced measurements on that date.
        </p>
        {goal && (
          <div className="st-note">
            <strong>
              Goal · {num(goal, 1)} {unit(key)}
            </strong>
            {current !== undefined && (
              <p>
                {num(Math.abs(current - goal), 2)} {unit(key)} from goal using the trend on{" "}
                {label(trend!.day)}.{" "}
                {rate !== undefined &&
                  "Recent change " + signed(rate * scale(key), 2) + " " + unit(key) + "/week."}
              </p>
            )}
            {start !== undefined && start !== goal && current !== undefined && (
              <>
                <Meter share={(current - start) / (goal - start)} />
                <p>
                  Starting trend · {num(start, 1)} {unit(key)}
                </p>
              </>
            )}
          </div>
        )}
      </section>
      <div className="st-split">
        <section className="nd-panel">
          <div className="nd-row">
            <h2>Log measurements</h2>
            <SaveButton
              secondary
              disabled={!!Object.keys(input).length}
              save={() => save({ ...strategy, unit: strategy.unit === "kg" ? "lb" : "kg" })}
            >
              Use {strategy.unit === "kg" ? "lb & in" : "kg & cm"}
            </SaveButton>
          </div>
          <div className="st-fields">
            <label>
              Date
              <input
                type="date"
                min="2020-04-01"
                max={today}
                value={day}
                onChange={(e) => {
                  choose(e.target.value);
                  edit({});
                }}
              />
            </label>
            {fields.map((k) => (
              <label key={k}>
                {bodyFields[k][0]} · {unit(k)}
                <input
                  type="number"
                  min="0"
                  inputMode="decimal"
                  value={
                    input[k] ?? (manual[k] !== undefined ? Number((manual[k]! * scale(k)).toFixed(2)) : "")
                  }
                  onChange={(e) => edit({ ...input, [k]: e.target.value })}
                />
              </label>
            ))}
          </div>
          <SaveButton
            disabled={!day || day > today || day < "2020-04-01" || !Object.keys(input).length}
            save={store}
          >
            Save measurements
          </SaveButton>
          <p>Clear a field and save to remove a manual value. Original Renpho records stay intact.</p>
        </section>
        <section className="nd-panel">
          <h2>{bodyFields[key][0]} history</h2>
          <p>Choose a date to enter or correct a measurement. Switching dates resets unsaved fields.</p>
          <div className="st-scroll st-candidates">
            {series
              .slice()
              .reverse()
              .filter((d) => d.observed != null)
              .map((d) => (
                <button
                  key={d.day}
                  aria-pressed={day === d.day}
                  onClick={() => {
                    choose(d.day);
                    edit({});
                  }}
                >
                  <span>
                    {label(d.day)}
                    <small>{strategy.body[d.day]?.[key] != null ? "Manual" : "Renpho"}</small>
                  </span>
                  <b>
                    {num(d.observed, 2)} {unit(key)}
                  </b>
                </button>
              ))}
          </div>
        </section>
      </div>
      <ProgressPhotos {...props} />
    </>
  );
}
