import test from "node:test";
import assert from "node:assert/strict";
import { pearsonP, rankCorrelations, experiments } from "../lib/correlations.mts";

test("Pearson tails and absolute ranking distinguish strength from evidence", () => {
  assert.ok(Math.abs(pearsonP(-0.5, 10) - 0.14111328125) < 1e-12);
  assert.ok(Math.abs(pearsonP(0.5, 7) - 0.2531699951) < 1e-9);
  assert.equal(pearsonP(1, 15), 0);
  assert.equal(pearsonP(0, 14), 1);
  const row = (r, n) => ({ r, points: Array(n) });
  const input = [row(null, 6), row(0, 20), row(0.8, 14), row(-1, 7), row(0.55, 14)];
  const ranked = rankCorrelations(input);
  assert.deepEqual(
    ranked.map((i) => i.r),
    [-1, 0.8, 0.55, 0, null],
  );
  assert.deepEqual(
    ranked.map((i) => i.evidence),
    ["Potential", "Significant", "Potential", "Weak", "Insufficient data"],
  );
  assert.equal(ranked[2].adjusted, ranked[2].p * 4);
  assert.ok(ranked[2].p < 0.05 && ranked[2].adjusted > 0.05);
  assert.equal(input[0].r, null);
});

test("dose pilots require usable contrasts and stay within observed amounts", () => {
  const points = Array.from({length:9}, (_,i) => ({x:80+5*i, y:9-i}));
  const ranked = rankCorrelations([{x:"carbs_g", y:"severity", lag:1, r:-1, points, groups:{cut:100, diff:-4}}]);
  const [plan] = experiments(ranked);
  assert.equal(plan.row.y, "severity");
  assert.equal(plan.row.lag, 1);
  assert.equal(plan.baseline, 100);
  assert.equal(plan.target, 110);
  for (const patch of [
    { x: "enzymes" },
    { y: "blood" },
    { y: "red" },
    { evidence: "Significant" },
    { groups: undefined },
    { r: 1 },
    { points: plan.row.points.map(() => ({ x: 100 })) },
  ])
    assert.deepEqual(experiments([{ ...plan.row, ...patch }]), []);
  assert.deepEqual(experiments(rankCorrelations([])), []);
});
