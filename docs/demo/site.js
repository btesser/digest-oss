import { dates, foods, macros, nutrition, sampleDays, symptoms, weekValues } from "./week.js";
import { assistant, comparison, connectedDay, correlationControls, defaultComparison, labHistory } from "./connections.js";

const get = (selector) => document.querySelector(selector);
const icon = name => `<svg viewBox="0 0 24 24" aria-hidden="true"><use href="#${name}"/></svg>`;
const dish = id => `<span aria-hidden="true" class="dish food-${id}"></span>`;
const quantity = value => value.toLocaleString("en-US", { maximumFractionDigits: 1 });
const labels = { kcal: "Calories", protein: "Protein", carbs: "Carbs", fat: "Fat", severity: "Symptom intensity" };
const view = get("#view");
const dialog = get("dialog");
const form = get("form");

let days = sampleDays();
let day = 9;
let selection = defaultComparison();
let marker = 0;
let metric = "kcal";
let noticeTimer;

function notify(message) {
  const status = get("#status");
  status.textContent = message;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => status.textContent = "", 2500);
}

function clock(time) {
  const [hour, minute] = time.split(":").map(Number);
  return `${hour % 12 || 12}:${String(minute).padStart(2, "0")} ${hour < 12 ? "AM" : "PM"}`;
}

function row(entry, index) {
  let name, detail;
  if (entry.kind === "meal") {
    name = foods[entry.food].name;
    detail = `Meal · ${quantity(nutrition([entry]).kcal)} kcal`;
  } else if (entry.kind === "symptom") {
    name = entry.name;
    detail = `Symptom · Intensity ${entry.severity}/10`;
  } else {
    name = "Bowel movement";
    detail = `Bristol type ${entry.bristol}`;
  }
  return `<button class="entry" data-index="${index}">
    <time>${clock(entry.time)}</time>
    <span class="marker ${entry.kind}">${icon(entry.kind)}</span>
    <span class="item"><strong>${name}</strong><small>${detail}</small></span>
    ${entry.kind === "meal" ? dish(entry.food) : ""}
    ${icon("next")}
  </button>`;
}

function dailyNutrition() {
  const totals = nutrition(days[day]);
  const energy = totals.kcal;
  if (!energy) return '<p class="empty">Add a meal to see daily totals.</p>';
  let offset = 0;
  // The ring shows shares of energy. The legend shows the corresponding weights.
  const arcs = macros.filter(key => totals[key]).map(key => {
    const share = 100 * totals[key] * (key === "fat" ? 9 : 4) / energy;
    const arc = `<circle class="${key}" cx="60" cy="60" r="53" pathLength="100"
      stroke-dasharray="${share === 100 ? share : share * 0.98} 100" stroke-dashoffset="${-offset}"/>`;
    offset += share;
    return arc;
  });
  return `<div class="nutrition">
    <div class="ring">
      <svg aria-hidden="true" viewBox="0 0 120 120">${arcs.join("")}</svg>
      <strong>${quantity(totals.kcal)}</strong>kcal
    </div>
    <dl>${macros.map(key => `<div class="${key}"><dt>${labels[key]}</dt><dd>${quantity(totals[key])} g</dd></div>`).join("")}</dl>
  </div>`;
}

function chart(key) {
  const start = day < 7 ? 0 : 7;
  const values = weekValues(days.slice(start, start + 7), key);
  const max = key === "severity" ? 10 : Math.max(1, ...values);
  const unit = key === "severity" ? " out of 10" : key === "kcal" ? " kcal" : " g";
  return `<div class="chart ${key}">${values.map((value, offset) => {
    const i = start + offset;
    const label = value === null ? "no entry" : quantity(value) + unit;
    return `<button data-day="${i}"
      aria-current="${day === i ? "date" : "false"}" title="${dates[i]} · ${label}">
      <span>${value === null ? "–" : quantity(value)}</span>
      <svg viewBox="0 0 24 100" preserveAspectRatio="none" aria-hidden="true">
        <rect width="24" height="100" rx="5"/>
        <rect y="${100 - 100 * value / max}" width="24" height="${100 * value / max}" rx="5"/>
      </svg>${dates[i].slice(0, 3)}<span class="sr-only">${dates[i].slice(3)} · ${labels[key]}, ${label}. Open journal</span>
    </button>`;
  }).join("")}</div>`;
}

function journal() {
  return `<div class="journal">
    <section class="panel timeline">
      <div class="heading">
        <h2>${dates[day]}</h2>
        <div class="arrows">
          <button class="circle" data-day="${day - 1}" aria-label="Previous day" ${day === 0 ? "disabled" : ""}>${icon("prev")}</button>
          <button class="circle" data-day="${day + 1}" aria-label="Next day" ${day === days.length - 1 ? "disabled" : ""}>${icon("next")}</button>
        </div>
        <button class="button primary" id="new-entry">${icon("add")}Add entry</button>
      </div>
      ${days[day].map(row).join("") || '<p class="empty">No entries yet. Try adding a meal or symptom.</p>'}
    </section>
    <aside>
      <section class="panel">
        <h3>Daily nutrition</h3>${dailyNutrition()}
      </section>
      <section class="panel">
        <h3>Symptoms this week</h3>
        <p>Highest intensity each day, out of 10</p>
        ${chart("severity")}
        <button class="link" data-view="insights">View insights ${icon("right")}</button>
      </section>
    </aside>
  </div>${connectedDay(day)}`;
}

function library() {
  return `<h2>Saved foods</h2><p>Choose a favorite to log on ${dates[day]}.</p>
    <div class="library">${foods.map((food, i) => `<button class="panel" data-food="${i}">
      ${dish(i)}<strong>${food.name}</strong><small>${food.ingredients}</small>
      <span class="link">${nutrition([{ kind: "meal", food: i, portions: 1 }]).kcal} kcal per serving ${icon("add")}</span>
    </button>`).join("")}</div>`;
}

function insights() {
  return `<div id="controls">${correlationControls(selection)}</div>
    <div id="comparison" aria-live="polite">${comparison(days, selection)}</div>
    <h2>June ${day < 7 ? "1–7" : "8–14"}</h2>
    <p>Select a day to see its journal. A dash means there’s no entry for that measure.</p>
    <div class="insights">
      <section class="panel">
        <div class="heading">
          <h3>Daily nutrition</h3>
          <select id="metric" aria-label="Nutrition measure">${["kcal", ...macros].map(key =>
            `<option value="${key}" ${key === metric ? "selected" : ""}>${labels[key]} (${key === "kcal" ? "kcal" : "g"})</option>`
          ).join("")}</select>
        </div>
        <div id="trends">${chart(metric)}</div>
      </section>
      <section class="panel">
        <h3>Symptoms</h3>
        <p>Highest intensity each day, out of 10</p>
        ${chart("severity")}
      </section>
    </div>`;
}

function render(tab = "journal") {
  for (const button of document.querySelectorAll(".toolbar button[data-view]")) {
    button.setAttribute("aria-pressed", String(button.dataset.view === tab));
  }
  view.innerHTML = {
    journal, foods: library, insights, labs: () => labHistory(marker),
    chat: () => assistant(day, days[day].some(e => e.example)),
  }[tab]();
}
const initialView = new URLSearchParams(location.search).get("view");
render(["journal", "chat", "labs", "foods"].includes(initialView) ? initialView : "insights");

function updateComparison(focus) {
  get("#controls").innerHTML = correlationControls(selection);
  get("#comparison").innerHTML = comparison(days, selection);
  get(focus).focus({ preventScroll: true });
}

get("#demo").addEventListener("click", event => {
  const button = event.target.closest("button");
  if (!button) return;
  const data = button.dataset;
  if (data.view) {
    render(data.view);
    if (!button.isConnected) returnToTop(data.view);
  } else if (button.id === "restore") {
    days = sampleDays();
    day = 9;
    selection = defaultComparison();
    marker = 0;
    metric = "kcal";
    render("insights");
    notify("Sample data restored");
  } else if (data.lag !== undefined) {
    selection.lag = Number(data.lag);
    updateComparison(`[data-lag="${data.lag}"]`);
  } else if (button.id === "simulate") {
    days[day].push({ kind: "meal", time: "15:15", food: 5, portions: 1, example: true });
    days[day].sort((a,b) => a.time.localeCompare(b.time));
    render("chat");
    get(".conversation .link").focus();
    notify("Sample meal saved");
  } else if (data.day !== undefined) {
    day = Number(data.day);
    render();
    const arrow = button.closest(".arrows");
    if (arrow) {
      const match = get(`[aria-label="${button.getAttribute("aria-label")}"]`);
      (match.disabled ? get(".arrows button:enabled") : match).focus({ preventScroll: true });
    } else {
      returnToTop("journal");
    }
  } else if (button.id === "new-entry" || data.food !== undefined || data.index !== undefined) {
    edit(data.index, Number(data.food ?? 0));
  }
});

function returnToTop(tab) {
  get(`.toolbar [data-view="${tab}"]`).focus({ preventScroll: true });
  get("#demo").scrollIntoView({ block: "start" });
}

view.addEventListener("change", event => {
  if (event.target.id === "metric") {
    metric = event.target.value;
    get("#trends").innerHTML = chart(metric);
  } else if (event.target.id === "first" || event.target.id === "second") {
    const { id, value } = event.target;
    if (id === "first" && value === selection.second) selection.second = selection.first;
    selection[id] = value;
    updateComparison("#" + id);
  } else if (event.target.id === "marker") {
    marker = Number(event.target.value);
    render("labs");
    get("#marker").focus({ preventScroll: true });
  }
});

function select(title, name, options, selected) {
  return `<label>${title}<select name="${name}">${options.map(([value, text]) =>
    `<option value="${value}" ${value === selected ? "selected" : ""}>${text}</option>`
  ).join("")}</select></label>`;
}

function fields(entry) {
  if (entry.kind === "symptom") {
    return select("Symptom", "symptom", symptoms.map(s => [s, s]), entry.name) +
      select("Intensity", "severity", Array.from({ length: 11 }, (_, n) => [n, n + " / 10"]), entry.severity);
  }
  if (entry.kind === "bowel") {
    return select("Bristol stool type", "bristol", Array.from({ length: 7 }, (_, i) => [i + 1, "Type " + (i + 1)]), entry.bristol);
  }
  return select("Saved food", "food", foods.map((food, i) => [i, food.name]), entry.food) +
    select("Servings", "portions", [0.5, 1, 1.5, 2].map(n => [n, n]), entry.portions);
}

function edit(index, food) {
  const entries = days[day];
  const existing = entries[index];
  const entry = existing ?? { kind: "meal", food, time: "15:30", portions: 1 };
  get("#dialog-title").textContent = existing ? "Edit entry" : "Add entry";
  get("#dialog-date").textContent = dates[day] + " · Sample data only";
  get("#editor").innerHTML = select("Entry type", "kind", [
    ["meal", "Meal or snack"], ["symptom", "Symptom"], ["bowel", "Bowel movement"],
  ], entry.kind) + `<label>Time<input type="time" name="time" required></label><div id="fields">${fields(entry)}</div>`;
  form.elements.time.value = entry.time;
  form.elements.kind.onchange = event => {
    const kind = event.target.value;
    get("#fields").innerHTML = fields(kind === entry.kind ? entry :
      { kind, food, portions: 1, name: symptoms[0], severity: 3, bristol: 4 });
  };

  const finish = (message, focusIndex) => {
    dialog.close();
    render();
    if (!existing) returnToTop("journal");
    else (get(`[data-index="${focusIndex}"]`) ?? get("#new-entry")).focus();
    notify(message);
  };
  get("#remove").hidden = !existing;
  get("#remove").onclick = () => {
    entries.splice(index, 1);
    finish("Entry deleted", Math.min(index, entries.length - 1));
  };
  form.onsubmit = event => {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(form));
    const saved = { kind: data.kind, time: data.time };
    if (saved.kind === "meal") {
      saved.food = Number(data.food);
      saved.portions = Number(data.portions);
    } else if (saved.kind === "symptom") {
      saved.name = data.symptom;
      saved.severity = Number(data.severity);
    } else {
      saved.bristol = Number(data.bristol);
    }
    if (existing) entries.splice(index, 1);
    entries.push(saved);
    entries.sort((a, b) => a.time.localeCompare(b.time));
    finish("Entry saved", entries.indexOf(saved));
  };
  dialog.showModal();
}

get("#cancel").onclick = () => dialog.close();
get("#copy-command").onclick = async () => {
  const code = get("code");
  try {
    await navigator.clipboard.writeText(code.textContent);
    notify("Setup commands copied");
  } catch {
    window.getSelection().selectAllChildren(code);
    notify("Commands selected. Copy them to your clipboard.");
  }
};
