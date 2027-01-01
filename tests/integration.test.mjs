import assert from "node:assert/strict";
import { test } from "node:test";
import { toBatch } from "../scripts/integration-template.mjs";
import { measurementBatch } from "../lib/import-measurements.mts";
import { trendRows } from "../lib/connected-trends.mts";

test("the integration template validates units, preserves zero and leaves missing dates empty", () => {
  const { measurements } = toBatch([{ day: "2026-06-08", milliliters: 0 }]);
  const [m] = measurements;
  assert.equal(m.source_id, m.date);
  const rows = trendRows([{ ...m, value: String(m.value) }], [m.date, "2026-06-09"], []);
  assert.deepEqual(rows.map(row => row.custom_bottle_water), [0, null]);
  for (const change of [
    { source: "custom_unknown" }, { source_id: "arbitrary" }, { unit: "oz" },
    { date: "2026-06-08T00:00:00Z", source_id: "2026-06-08T00:00:00Z" },
    { metric: "weight" }, { value: Infinity }, { extra: "unrecognized" },
  ]) {
    assert.throws(() => measurementBatch.parse({ measurements: [{ ...m, ...change }] }));
  }
  assert.throws(() => measurementBatch.parse({ measurements: [m, m] }));
  assert.throws(() => toBatch([{ day: m.date, milliliters: -5 }]));
});
