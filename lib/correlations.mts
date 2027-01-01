import type { patterns } from "./patterns";

// Two-sided Pearson null tail. With r = sin(theta), integrate cos^(n-2)
// from asin(|r|) to pi/2 using the normalized power reduction recurrence.
export function pearsonP(r: number, n: number) {
  const a = Math.min(1, Math.abs(r));
  const s = Math.sqrt(1 - a * a);
  let p = n % 2 ? (2 * Math.acos(a)) / Math.PI : 1 - a;
  let term = n % 2 ? (2 * a * s) / Math.PI : (a * s * s) / 2;
  for (let k = n % 2 ? 3 : 4; k < n; k += 2) {
    p -= term;
    term *= (s * s * (k - 1)) / k;
  }
  return Math.max(0, Math.min(1, p));
}

export function rankCorrelations(items: ReturnType<typeof patterns>) {
  const tests = items.filter((i) => i.r !== null).length;
  return items
    .map((item) => {
      const n = item.points.length;
      const p = item.r === null ? null : pearsonP(item.r, n);
      const adjusted = p === null ? null : Math.min(1, p * tests);
      const evidence =
        adjusted === null
          ? "Insufficient data"
          : n >= 14 && adjusted < 0.05
            ? "Significant"
            : Math.abs(item.r!) >= 0.25 || p! < 0.05
              ? "Potential"
              : "Weak";
      return { ...item, p, adjusted, evidence };
    })
    .sort(
      (a, b) =>
        (b.r === null ? -1 : Math.abs(b.r)) - (a.r === null ? -1 : Math.abs(a.r)) ||
        b.points.length - a.points.length,
    );
}

export function experiments(rows: ReturnType<typeof rankCorrelations>) {
  const plans = [];
  const used = new Set<string>();
  for (const row of rows) {
    if (
      row.evidence !== "Potential" ||
      !row.groups ||
      used.has(row.x) ||
      !["carbs_g", "fat_g", "fiber_g"].includes(row.x) ||
      ["blood", "red"].includes(row.y) ||
      Math.sign(row.groups.diff) !== Math.sign(row.r!)
    )
      continue;
    const baseline = Math.floor(row.groups.cut);
    // Stay within observed intake, with at least three examples at the higher level.
    const upper = row.points.map((p) => p.x).sort((a, b) => b - a)[2];
    const target = Math.min(Math.floor(upper), Math.floor(baseline * 1.2));
    if (baseline <= 0 || target <= baseline || target <= row.groups.cut) continue;
    plans.push({ row, baseline, target });
    used.add(row.x);
    if (plans.length === 2) break;
  }
  return plans;
}
