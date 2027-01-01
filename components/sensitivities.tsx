"use client";
import { useMemo, useState } from "react";
import { ArrowUpRight, Bookmark, Search } from "lucide-react";
import { afterMeals, compareExposure, foodQuery, groupNames, outcomes } from "@/lib/sensitivities";
import { label, num, SaveButton, signed, type StrategyProps } from "./strategy-shared";

export function Sensitivities({ days, history, strategy, save, openDay, today }: StrategyProps) {
  const [outcome, setOutcome] = useState("severity"),
    [lag, setLag] = useState(1),
    [possible, setPossible] = useState(false);
  const [selected, select] = useState(""),
    [search, query] = useState(""),
    [hours, setHours] = useState(6);
  const [, metric, unit] = outcomes.find(([key]) => key === outcome)!;
  const frequent = useMemo(() => {
    const counts = new Map<string, Set<string>>();
    for (const d of days)
      for (const f of d.exposures ?? []) {
        const name = f.food.toLowerCase().trim();
        if (!counts.has(name)) counts.set(name, new Set());
        counts.get(name)!.add(d.day);
      }
    return [...counts].sort((a, b) => b[1].size - a[1].size).map(([name]) => name);
  }, [days]);
  const custom =
    groupNames.find((k) => k.toLowerCase() === search.trim().toLowerCase()) ??
    foodQuery(days, search.trim());
  const watch = Array.from(new Set(strategy.watch.map((q) => foodQuery(days, q))));
  const names = Array.from(
    new Set([
      ...watch,
      ...groupNames,
      ...frequent.slice(0, 12).map((q) => foodQuery(days, q)),
      ...(selected ? [selected] : []),
    ]),
  );
  const compare = (input: typeof days, name: string) =>
    compareExposure(input, name, outcome, lag, strategy, today, possible);
  const rows = names
    .map((name) => compare(days, name))
    .filter((r) => r.seen.length || watch.includes(r.query) || r.query === selected)
    .sort(
      (a, b) =>
        Number(watch.includes(b.query)) - Number(watch.includes(a.query)) ||
        Number(b.diff !== undefined) - Number(a.diff !== undefined) ||
        Math.min(b.withFood.length, b.other.length) - Math.min(a.withFood.length, a.other.length) ||
        b.seen.length - a.seen.length,
    );
  const name = custom || selected || rows[0]?.query || "Wheat";
  const detail = rows.find((r) => r.query === name) ?? compare(days, name);
  const completeWith = detail.withFood.filter((p) => !p.partial);
  const completeOther = detail.other.filter((p) => !p.partial);
  const average = (rows: typeof completeWith) => rows.reduce((sum, row) => sum + row.value!, 0) / rows.length;
  const suggestOmission =
    !possible &&
    detail.diff !== undefined &&
    detail.diff > 0 &&
    !detail.stable &&
    unit === "/10" &&
    outcome !== "fermentation_score" &&
    Math.min(completeWith.length, completeOther.length) >= 3 &&
    average(completeWith) > average(completeOther);
  const prior = compare(history.slice(-2 * days.length, -days.length), name);
  const followed = afterMeals(days, name, outcome, hours, possible);
  const pinned = watch.includes(name);
  const meals = days.flatMap((d) => d.exposures ?? []);
  const annotations = detail.pairs.filter((p) => p.mentions).length;
  const coFoods = rows
    .filter((r) => r.query !== name)
    .map((r) => ({
      name: r.query,
      n: r.seen.filter((s) => detail.seen.some((d) => d.day === s.day)).length,
    }))
    .filter((r) => r.n >= 2)
    .sort((a, b) => b.n - a.n)
    .slice(0, 3);
  const display = (v?: number) =>
    v === undefined ? "—" : num(v, 1) + (unit === "/10" || unit === "%" ? unit : " " + unit);
  const scale = Math.max(
    unit === "/10" ? 10 : unit === "%" ? 100 : 1,
    ...detail.pairs.map((r) => r.value ?? 0),
  );
  return (
    <>
      <section className="nd-panel st-controls">
        <div className="nd-row">
          <h2>Food sensitivities</h2>
          <span className="st-caption">
            {meals.length} portions · {meals.filter((m) => m.complete).length} full ingredient lists
          </span>
        </div>
        <p>
          Compare days a food was mentioned with days it wasn’t. A missing ingredient list can hide an
          exposure. These patterns can’t establish intolerance or identify a cause.
        </p>
        <div className="st-fields">
          <label>
            Food or ingredient
            <div className="st-search">
              <Search size={15} />
              <input
                type="search"
                list="st-foods"
                maxLength={80}
                placeholder="Try peanut butter"
                value={search}
                onChange={(e) => query(e.target.value)}
              />
            </div>
          </label>
          <datalist id="st-foods">
            {[...new Set([...watch, ...groupNames, ...frequent])].map((n) => (
              <option key={n} value={n} />
            ))}
          </datalist>
          <label>
            Compare
            <select aria-label="Compare" value={outcome} onChange={(e) => setOutcome(e.target.value)}>
              {outcomes.map(([k, title]) => (
                <option key={k} value={k}>
                  {title}
                </option>
              ))}
            </select>
          </label>
          <label>
            Timing
            <select value={lag} onChange={(e) => setLag(+e.target.value)}>
              <option value={0}>Same day</option>
              <option value={1}>Next day</option>
              <option value={2}>Two days later</option>
            </select>
          </label>
        </div>
        <label className="st-check">
          <input type="checkbox" checked={possible} onChange={(e) => setPossible(e.target.checked)} />{" "}
          Include possible ingredients and trigger tags
        </label>
      </section>
      <div className="st-split st-watch">
        <article className="nd-panel st-result">
          <div className="nd-row">
            <h2>{name}</h2>
            <SaveButton
              secondary
              disabled={!pinned && (watch.length >= 60 || name.length > 80)}
              save={async () => {
                await save({
                  ...strategy,
                  watch: pinned ? watch.filter((w) => w !== name) : [name, ...watch],
                });
                select(name);
                query("");
              }}
            >
              {pinned ? "Unpin" : "Track food"}
            </SaveButton>
          </div>
          <span className="st-caption">
            {metric} · {["same day", "next day", "two days later"][lag]}
          </span>
          <div className="st-compare">
            {(
              [
                ["Mentioned", detail.a, detail.withFood.length],
                ["No mention", detail.b, detail.other.length],
              ] as const
            ).map(([text, value, n], i) => (
              <div key={text}>
                <div className="nd-row">
                  <span>
                    {text} · {n} days
                  </span>
                  <b>{display(value)}</b>
                </div>
                <div>
                  <i
                    style={{
                      width: ((value ?? 0) * 100) / scale + "%",
                      background: i ? "#87a3bd" : "#407e67",
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
          <div className="st-note">
            {detail.diff === undefined ? (
              <strong>Need 3 observed days in each group</strong>
            ) : (
              <strong>
                {signed(detail.diff)}{" "}
                {unit === "%" ? "percentage points" : unit === "/10" ? "points" : unit} difference
              </strong>
            )}
            <p>
              {detail.diff !== undefined &&
                (detail.stable
                  ? "The direction holds when any one day is removed. "
                  : "Limited or inconsistent evidence. ")}
              {annotations - detail.withFood.length} mention days lack a finished follow-up.{" "}
              {detail.excluded} food days excluded.
            </p>
            {prior.diff !== undefined && (
              <p>
                Previous {days.length} days · {signed(prior.diff)} difference across {prior.withFood.length}{" "}
                vs {prior.other.length} days.
              </p>
            )}
          </div>
          {suggestOmission && (
            <div className="st-note">
              <strong>Suggested experiment · Three days without {name}</strong>
              <p>
                {metric} was higher on average for mentions in complete logs ({completeWith.length} with,{" "}
                {completeOther.length} without). If this is an optional food you can safely skip, compare
                three usual days with three days without it. Keep other foods and timing similar. Record every
                meal and rate {metric.toLowerCase()} {["the same day", "the next day", "two days later"][lag]}
                , including zero when absent. Compare the two averages. A missing mention doesn’t confirm
                absence.
              </p>
              <p>Keep prescribed diets and medicines unchanged. Never reintroduce a suspected allergen.</p>
            </div>
          )}
          {coFoods.length > 0 && (
            <>
              <h3>Often logged together</h3>
              <div className="st-tags">
                {coFoods.map((f) => (
                  <button
                    key={f.name}
                    onClick={() => {
                      select(f.name);
                      query("");
                    }}
                  >
                    {f.name} · {f.n}/{annotations}
                  </button>
                ))}
              </div>
            </>
          )}
          <details open={!!custom} key={custom ? "search" : "normal"}>
            <summary>Review the dates & meals ({detail.pairs.length})</summary>
            <div className="st-scroll">
              {detail.pairs
                .slice()
                .reverse()
                .map((r) => (
                  <div key={r.day} className="st-pair">
                    <button onClick={() => openDay(r.day)}>
                      {label(r.day)} <ArrowUpRight size={12} />
                      <small>
                        {r.mentions ? r.meals.join(" · ") : "No mention"}
                        {r.possible ? " · Possible" : ""}
                        {r.partial ? " · Partial ingredient list" : ""}
                      </small>
                    </button>
                    {r.value != null ? (
                      <button onClick={() => openDay(r.end)}>
                        {display(r.value)}
                        <small>{label(r.end)} ↗</small>
                      </button>
                    ) : (
                      <small>No rating</small>
                    )}
                  </div>
                ))}
            </div>
          </details>
        </article>
        <article className="nd-panel">
          <h2>Explore foods</h2>
          <p>
            Ordered by coverage. Values show the average difference for {metric.toLowerCase()}. Pinned foods
            appear first.
          </p>
          <div className="st-scroll st-candidates">
            {rows.map((r) => (
              <button
                key={r.query}
                aria-pressed={r.query === name}
                onClick={() => {
                  select(r.query);
                  query("");
                  document.querySelector(".st-result")?.scrollIntoView({ block: "nearest" });
                }}
              >
                <span>
                  {watch.includes(r.query) && <Bookmark size={13} />} {r.query}
                  <small>
                    {r.withFood.length} with · {r.other.length} without a mention
                  </small>
                </span>
                <b>{r.diff === undefined ? "—" : signed(r.diff)}</b>
              </button>
            ))}
            {!rows.length && (
              <p>Log meals and symptom ratings on several dates, or pin a food to start following it.</p>
            )}
          </div>
        </article>
      </div>
      {unit === "/10" && outcome !== "fermentation_score" && (
        <section className="nd-panel">
          <div className="nd-row">
            <h2>After {name}</h2>
            <select aria-label="Follow-up window" value={hours} onChange={(e) => setHours(+e.target.value)}>
              {[2, 4, 6, 12, 24].map((n) => (
                <option key={n} value={n}>
                  Within {n} hours
                </option>
              ))}
            </select>
          </div>
          <p>
            First {metric.toLowerCase()} rating after each logged meal, in journal time.{" "}
            {followed.filter((f) => f.score !== undefined).length} of {followed.length} have a rating. One
            rating can follow several meals.
          </p>
          <div className="st-scroll">
            {followed.map((f) => (
              <div key={f.time} className="st-pair">
                <button onClick={() => openDay(f.time.slice(0, 10))}>
                  {label(f.time.slice(0, 10))} · {f.time.slice(11, 16)} ↗
                  <small>
                    {f.foods.join(", ")}
                    {f.intervening ? " · Other food logged in between" : ""}
                  </small>
                </button>
                {f.next ? (
                  <button onClick={() => openDay(f.next!.slice(0, 10))}>
                    {display(f.score)}
                    <small>+{num((Date.parse(f.next) - Date.parse(f.time)) / 60000)} min ↗</small>
                  </button>
                ) : (
                  <small>No rating</small>
                )}
              </div>
            ))}
          </div>
        </section>
      )}
      <details className="st-help">
        <summary>How food comparisons work</summary>
        <p>
          Day averages use finished dates with at least two meals or snacks, or one marked complete. Planned
          meals, unresolved meals, partial days and unobserved outcomes are excluded. Explicit zero scores
          count. Same-day ratings can precede a meal. The timed list separately includes individual meals,
          even today, within the visible period.
        </p>
        <p>
          Search matches whole words in saved portions, ingredient names and labels. Some come from
          estimates. Possible tags, advisory labels and low-confidence ingredients are excluded from both
          groups unless enabled. Milk & dairy includes whey and cheese and does not measure lactose.
          Caffeine includes coffee and quantified caffeine. Servings and other foods may differ. Checking
          many foods increases the chance of coincidences.
        </p>
        <p>
          Symptoms use the highest recorded score each day. Bristol values use the share of rated movements.
          Glucose needs 216 readings per day. A missing rating never means zero. Discuss persistent symptoms
          with a clinician before cutting out food groups.
        </p>
      </details>
    </>
  );
}
