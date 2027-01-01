import { compare, dates, readings, weather, weekValues } from "./week.js";

const measures = {
  ...readings,
  carbs: ["Journal", "Carbs", "g"],
  protein: ["Journal", "Protein", "g"],
  severity: ["Journal", "Peak symptom", "/10"],
};

function value(number, unit) {
  if (number == null) return "No reading";
  return number + (unit && !/^[°%/]/.test(unit) ? " " : "") + unit;
}

export function connectedDay(day) {
  const sources = [...Object.values(readings), ["Open-Meteo", "Outdoor temperature", "°F", weather]];
  return `<section class="panel daily">
    <h3>Connected readings</h3>
    <div>${sources.map(([source, name, unit, series]) =>
      `<div><small>${source}</small>${name}<strong>${value(series[day], unit)}</strong></div>`).join("")}</div>
  </section>`;
}

export function defaultComparison() {
  return { first: "room", second: "sleep", lag: 0 };
}

function measureSelect(id, label, selected, skip) {
  return `<label>${label}<select id="${id}">${Object.entries(measures)
    .filter(([key]) => key !== skip)
    .map(([key, [source, name]]) => `<option value="${key}" ${selected === key ? "selected" : ""}>${source} · ${name}</option>`)
    .join("")}</select></label>`;
}

export function correlationControls({ first, second, lag }) {
  return `<div class="heading compare-heading">
    <h2>Correlations</h2>
    <div class="timing" role="group" aria-label="Compare timing">
      ${["Same day", "Next day", "2 days later"].map((label, i) =>
        `<button data-lag="${i}" aria-pressed="${lag === i}">${label}</button>`).join("")}
    </div>
  </div>
  <div class="selectors">
    ${measureSelect("first", "First measure", first)}
    ${measureSelect("second", "Second measure", second, first)}
  </div>`;
}

function scatter(points, xLabel, yLabel, r) {
  if (!points.length) return '<p class="empty">No paired dates. Choose another measure.</p>';
  const axis = key => {
    const data = points.map(p => p[key]);
    const min = Math.min(...data), max = Math.max(...data);
    const pad = (max - min) * 0.1 || 1;
    return { lo: min - pad, hi: max + pad, mean: data.reduce((a,b) => a + b, 0) / data.length };
  };
  const x = axis("x"), y = axis("y");
  const left = n => 100 * (n - x.lo) / (x.hi - x.lo);
  const top = n => 100 * (y.hi - n) / (y.hi - y.lo);
  const tick = (axis, i) => Number((axis.lo + (axis.hi - axis.lo) * i / 4).toFixed(1));
  let line = "";
  if (r != null) {
    const sum = fn => points.reduce((total, p) => total + fn(p), 0);
    const slope = sum(p => (p.x - x.mean) * (p.y - y.mean)) / sum(p => (p.x - x.mean) ** 2);
    const fit = n => top(y.mean + slope * (n - x.mean));
    line = `<line x1="0%" x2="100%" y1="${fit(x.lo)}%" y2="${fit(x.hi)}%" />`;
  }
  return `<div class="plot">
    <strong>${yLabel}</strong>
    <div class="graph" aria-hidden="true">
      ${[0,1,2,3,4].map(i => `<span class="tick">${tick(y, 4-i)}</span><span class="tick-x">${tick(x, i)}</span>`).join("")}
      <svg>${line}${points.map(p => `<circle cx="${left(p.x)}%" cy="${top(p.y)}%" r="6">
        <title>June ${p.day+1} · ${p.x} / ${p.y}</title></circle>`).join("")}</svg>
    </div>
    <strong>${xLabel}</strong>
  </div>`;
}

export function comparison(days, { first, second, lag }) {
  const series = key => measures[key][3] ?? weekValues(days, key);
  const { points, r } = compare(series(first), series(second), lag);
  const [a, x, u] = measures[first], [b, y, v] = measures[second];
  const label = (name, unit) => unit ? name + " (" + unit + ")" : name;
  let summary;
  if (r === null) summary = points.length < 7 ? "Digest needs at least seven paired dates." : "One measure has no variation.";
  else if (Math.abs(r) < 0.2) summary = "These measures show little linear association in this sample.";
  else if (first === "room" && second === "sleep" && lag === 0) {
    summary = "Warmer days coincided with lower sleep scores. WHOOP dates sleep by wake time. Try Next day to compare the following night.";
  } else {
    const timing = ["on the same day", "the next day", "two days later"][lag];
    summary = `Higher ${x.toLowerCase()} readings tended to go with ${r > 0 ? "higher" : "lower"} ${y.toLowerCase()} readings ${timing}.`;
  }
  return `<section class="panel comparison">
    <div class="results">
      ${scatter(points, label(x,u), label(y,v), r)}
      <div class="summary">
        <small>${a} × ${b}</small>
        <div class="score">${r === null ? "—" : (r > 0 ? "+" : "") + r.toFixed(2).replace("-", "−")}</div>
        <strong>Pearson’s r · ${points.length} paired days</strong>
        <p>${summary}</p>
        <small>June 1–14 · Missing values skipped. A correlation can’t establish cause.</small>
      </div>
    </div>
    <details class="pairs">
      <summary>Inspect the paired dates</summary>
      <p>Open either date to check the original entries. WHOOP sleep is dated by wake time.</p>
      <table><thead><tr><th>${a} · ${x}</th><th>${b} · ${y}</th></tr></thead>
        <tbody>${points.map(p => `<tr><td><button data-day="${p.day}">Jun ${p.day+1} · ${value(p.x,u)}</button></td>
          <td><button data-day="${p.end}">Jun ${p.end+1} · ${value(p.y,v)}</button></td></tr>`).join("")}</tbody>
      </table>
    </details>
  </section>`;
}

// Fictional reports. The ranges belong to these examples only.
const labs = [
  ["Ferritin", "ng/mL", "20–180", [61, 58, 65, 69]],
  ["Vitamin D", "ng/mL", "30–80", [34, 37, 35, 41]],
  ["HDL cholesterol", "mg/dL", "40–90", [57, 54, 60, 59]],
];
const draws = ["Sep 4, 2025", "Dec 6, 2025", "Mar 2, 2026", "Jun 10, 2026"];

export function labHistory(index) {
  const [name, unit, interval, values] = labs[index];
  return `<h2>Lab history</h2>
    <p>Four fictional Function Health reports. Compare one marker over time with the units and interval from the report.</p>
    <section class="panel lab">
      <label>Lab marker<select id="marker">${labs.map(([marker], i) =>
        `<option value="${i}" ${i === index ? "selected" : ""}>${marker}</option>`).join("")}</select></label>
      <div class="draws">${values.map((n,i) => `<div>
        <strong>${n} ${unit}</strong>
        <svg viewBox="0 0 30 100" aria-hidden="true"><rect x="0" width="30" y="${100-n}" height="${n}" rx="4"/></svg>
        <small>${draws[i]}</small></div>`).join("")}
      </div>
      <p>${name} · Sample report interval ${interval} ${unit}. The full app keeps different methods and units separate.</p>
      <button class="link" data-day="9">Open the June 10 journal →</button>
    </section>`;
}

export function assistant(day, saved) {
  return `<h2>Log once by voice</h2>
    <p>Interactive example for ${dates[day]}. This simulation uses a preset transcript. Your microphone stays off.</p>
    <div class="conversation">
      <section class="panel">
        <small>1 · Dictate in ChatGPT</small>
        <blockquote>“I had a bowl of tomato basil soup at 3:15 this afternoon. Log it in Digest and check that it saved.”</blockquote>
        <button class="button primary" id="simulate" ${saved ? "disabled" : ""}>${saved ? "Saved to sample journal" : "Run example"}</button>
      </section>
      <section class="panel">
        <small>2 · ChatGPT ↔ Digest</small>
        <h3>${saved ? "Soup logged at 3:15 PM" : "Save and read back"}</h3>
        <p>${saved ? "The sample meal is in the timeline. Check the portion and updated daily totals." :
          "With the Digest MCP connection authorized, ChatGPT can save a structured meal, then read it back for you to check."}</p>
        <small>3 · Digest ↔ FoodMarble</small>
        <h3>${saved ? "Available to the sample bridge" : "Share the meal"}</h3>
        <p>A separate bridge can pick up eligible meals when you enable outbound sharing. It can send breath tests and symptom check-ins back to Digest.</p>
        ${saved ? '<button class="link" data-view="journal">View the sample entry →</button>' : ""}
      </section>
    </div>
    <p class="simulation">No accounts or services are contacted. Real logging requires a compatible ChatGPT setup and approval for writes.</p>`;
}
