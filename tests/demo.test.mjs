import assert from "node:assert/strict";
import test from "node:test";
import { dates, foods, nutrition, sampleWeek, weekValues } from "../docs/demo/week.js";

test("demo days start in time order and reset independently", () => {
  const week = sampleWeek();
  assert.equal(week.length, dates.length);
  for (const entries of week) {
    const times = entries.map(entry => entry.time);
    assert.deepEqual(times, times.toSorted());
    for (const entry of entries) {
      if (entry.kind === "meal") assert.ok(foods[entry.food] && entry.portions > 0);
    }
  }
  week[2][0].portions = 1.5;
  assert.equal(nutrition(week[2]).kcal, 1914);
  assert.equal(weekValues(week, "protein")[2], 101);
  assert.equal(nutrition(sampleWeek()[2]).kcal, 1704);
});

test("demo charts distinguish missing entries from zero and show the highest rating", () => {
  const week = [
    [],
    [{ kind: "symptom", severity: 0 }],
    [{ kind: "symptom", severity: 6 }, { kind: "symptom", severity: 2 }],
    [{ kind: "meal", food: 8, portions: 0.5 }],
  ];
  assert.deepEqual(weekValues(week, "severity"), [null, 0, 6, null]);
  assert.deepEqual(weekValues(week, "kcal"), [null, null, null, 48]);
  assert.deepEqual(weekValues(week, "protein"), [null, null, null, 0]);
});
