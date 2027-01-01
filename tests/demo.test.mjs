import assert from "node:assert/strict";
import test from "node:test";
import { compare, readings, dates, foods, nutrition, sampleDays, weekValues } from "../docs/demo/week.js";

test("demo days start in time order and reset independently", () => {
  const days = sampleDays();
  assert.equal(days.length, dates.length);
  for (const entries of days) {
    const times = entries.map(entry => entry.time);
    assert.deepEqual(times, times.toSorted());
    for (const entry of entries) {
      if (entry.kind === "meal") assert.ok(foods[entry.food] && entry.portions > 0);
    }
  }
  days[9][0].portions = 1.5;
  assert.equal(nutrition(days[9]).kcal, 1914);
  assert.equal(weekValues(days, "protein")[9], 101);
  assert.equal(nutrition(sampleDays()[9]).kcal, 1704);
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

test("correlations pair by calendar date before skipping gaps and require seven varying pairs", () => {
  const { room, sleep } = readings;
  const { points, r } = compare(room[3], sleep[3], 0);
  assert.equal(points.length, 14);
  assert.equal(r.toFixed(2), "-0.75");
  assert.equal(compare(room[3], sleep[3], 1).r.toFixed(2), "-0.45");
  const xs = [0, 1, 2, 3, 4, 5, 6, 7, 8];
  const ys = [50, 10, null, 8, 7, 6, 5, 4, 3];
  const tomorrow = compare(xs, ys, 1);
  assert.equal(tomorrow.r, -1);
  assert.equal(tomorrow.points.length, 7);
  assert.deepEqual(tomorrow.points[1], { x: 2, y: 8, day: 2, end: 3 });
  assert.equal(compare(xs, ys, 2).r, null);
  assert.equal(compare(xs, xs.map(() => 2), 0).r, null);
});
