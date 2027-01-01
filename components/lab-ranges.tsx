"use client";
import { useState } from "react";
import type { LabResult } from "@/lib/lab-results.mts";
import type { Band } from "@/lib/lab-results.mts";
import { noTarget } from "@/lib/lab-guidance.mts";
import "./lab-ranges.css";

const layers = ["reference", "performance", "clinical"] as const;
type Layer = (typeof layers)[number];
const titles = {
  reference: "Reference",
  performance: "Performance · exploratory",
  clinical: "Imported clinical target",
};
function display(text: string, unit: string) {
  return !unit || text.includes(unit) || !/[0-9]/.test(text) ? text : text + " " + unit;
}
export function rangeText(r: LabResult, layer: Layer) {
  const { original, reason, performance, clinical } = r.ranges;
  if (layer === "reference")
    return original
      ? "Lab · " +
          display(
            original,
            r.report?.reportUnit && r.report.reportUnit !== "-"
              ? r.report.reportUnit
              : r.unit || r.unitLabel,
          )
      : reason;
  if (layer === "performance")
    return performance ? "Exploratory · " + display(performance, r.unitLabel) + " · " + noTarget : noTarget;
  return clinical ? "Imported clinical · " + display(clinical, r.unitLabel) : "";
}
export function LabSources({ r }: { r: LabResult }) {
  const { raw, report, ranges } = r;
  return (
    <details className="lab-source">
      <summary>Sources &amp; method</summary>
      <div>
        <strong>
          {r.provider || r.source} · {r.date}
        </strong>
        <p>
          {report?.document || "Imported record"} · {r.panel || "Panel not supplied"}
        </p>
        <p>
          {r.specimen || "Specimen unspecified"} · {r.method || "Method unspecified"}
        </p>
        <p>{r.population || report?.population || "Age and sex applicability not supplied"}</p>
        <p>
          Original · {raw.code || raw.marker} · {raw.timestamp || raw.date} · {raw.value} {raw.unit} ·{" "}
          {raw.reference || "No interval in import"} {raw.flag}
        </p>
        {report?.reportedName && (
          <p>
            Report · {report.reportedName} · {report.reportUnit}
          </p>
        )}
        {report?.detail && <p>{report.detail}</p>}
        {report?.context && <p>{report.context}</p>}

        {ranges.performance && <p>{noTarget}</p>}
      </div>
    </details>
  );
}
export function RangeSummary({ r }: { r: LabResult }) {
  return (
    <div className="lab-summary">
      <div>
        <span>Reference</span> {rangeText(r, "reference")}
      </div>
      <div>
        <span>Performance</span> {rangeText(r, "performance")}
      </div>
      {r.ranges.clinical && <div>{rangeText(r, "clinical")}</div>}
      <LabSources r={r} />
    </div>
  );
}
export function RangeCells({ r }: { r: LabResult }) {
  return (
    <>
      <td className="lab-wrap">
        {rangeText(r, "reference")}
        <LabSources r={r} />
      </td>
      <td className="lab-wrap">
        {rangeText(r, "performance")}
        {r.ranges.clinical && <div className="lab-clinical">{rangeText(r, "clinical")}</div>}
      </td>
    </>
  );
}

function DrawBand({
  band,
  layer,
  x,
  width,
  y,
}: {
  band: Band;
  layer: Layer;
  x: number;
  width: number;
  y: (n: number) => number;
}) {
  const { low, high, sign } = band;
  const top = y(high ?? low!),
    bottom = y(low ?? high!);
  const w = width * { reference: 0.88, performance: 0.63, clinical: 0.45 }[layer];
  return (
    <g className={"lab-" + layer} data-band={layer}>
      {bottom > top && (
        <rect
          x={x - w / 2}
          y={top}
          width={w}
          height={bottom - top}
          rx={2}
          fill="currentColor"
          opacity={layer === "clinical" ? 0.15 : 0.18}
        />
      )}
      {[...new Set([top, bottom])].map((h) => (
        <line
          key={h}
          x1={x - w / 2}
          x2={x + w / 2}
          y1={h}
          y2={h}
          stroke="currentColor"
          strokeWidth={layer === "reference" ? 1.6 : 2.3}
          strokeDasharray={layer === "performance" ? "5 2" : layer === "clinical" ? "2 2" : undefined}
        />
      ))}
      {sign && (
        <text x={x - w / 2} y={top - 4} fontSize="12" fill="currentColor">
          {sign}
        </text>
      )}
    </g>
  );
}

export function LabChart({ visits }: { visits: LabResult[] }) {
  const [active, setActive] = useState(0);
  const [visible, toggle] = useState({ reference: true, performance: true, clinical: true });
  const r = visits[active] || visits[0];
  const rows = visits.slice().reverse();
  const series = layers.filter((l) => rows.some((v) => v.bands[l]));
  const points = rows.flatMap((v) => (v.exact === null ? [] : [v.exact]));
  const bounds = rows
    .flatMap((v) => series.flatMap((l) => (visible[l] ? [v.bands[l]?.low, v.bands[l]?.high] : [])))
    .filter((n): n is number => n != null);
  const values = [...points, ...bounds];
  const lo = Math.min(...values),
    hi = Math.max(...values);
  const delta = hi === lo ? Math.max(1, Math.abs(hi) * 0.1) : hi - lo;
  const y = (v: number) => (hi === lo ? 103 : 181 - (152 * (v - lo)) / delta);
  const width = Math.max(314, rows.length * 54 + 68),
    step = (width - 68) / rows.length;
  const x = (i: number) => 56 + step * (i + 0.5);
  const numeric = points.length > 0 || (rows.some((v) => v.sortValue !== null) && series.length > 0);
  return (
    <>
      <div className="hp-latest">
        <strong>
          {r.value} {r.unitLabel}
        </strong>
        <span>
          {active === 0 ? "Latest" : "Selected"} · {r.date} · {r.provider || r.source}
        </span>
        <b className="hp-flag">{r.flag}</b>
      </div>
      <RangeSummary r={r} />
      {numeric ? (
        <div className="lab-graph">
          <div className="lab-legend">
            <b>● Result {r.unitLabel && "· " + r.unitLabel}</b>
            {series.map((layer) => (
              <label key={layer} className={"lab-" + layer}>
                <input
                  type="checkbox"
                  checked={visible[layer]}
                  onChange={() => toggle({ ...visible, [layer]: !visible[layer] })}
                />
                {titles[layer]}
              </label>
            ))}
          </div>
          <div className="lab-svg" dir="rtl">
            <svg
              direction="ltr"
              viewBox={"0 0 " + width + " 228"}
              style={{ minWidth: Math.min(width, Math.max(220, rows.length * 46 + 64)) }}
              role="group"
              aria-label={r.label + " history in " + (r.unitLabel || "reported scale")}
            >
              {values.length > 0 &&
                Array.from({ length: 5 }, (_, i) => {
                  const n = hi === lo ? lo + ((i - 2) * delta) / 2 : lo + (i * delta) / 4;
                  const pos = hi === lo ? 103 - (i - 2) * 38 : y(n);
                  return (
                    <g key={i}>
                      <line x1={51} x2={width - 6} y1={pos} y2={pos} stroke="#dee4dc" />
                      <text x={46} y={pos + 4} textAnchor="end" fontSize={11} fill="#56695d">
                        {Number(n.toPrecision(5))}
                      </text>
                    </g>
                  );
                })}
              {rows.map((v, i) => (
                <g key={i}>
                  {v === r && (
                    <rect
                      x={x(i) - step / 2}
                      y={6}
                      width={step}
                      height={218}
                      rx={6}
                      fill="#365d46"
                      opacity={0.055}
                    />
                  )}
                  {series.map((l) =>
                    visible[l] && v.bands[l] ? (
                      <DrawBand
                        key={l}
                        layer={l}
                        band={v.bands[l]}
                        x={x(i)}
                        width={Math.min(step, 200)}
                        y={y}
                      />
                    ) : null,
                  )}
                </g>
              ))}
              {rows.map((v, i) => {
                const prev = rows[i - 1];
                return (
                  <g
                    key={i}
                    role="button"
                    tabIndex={0}
                    aria-pressed={v === r}
                    aria-label={
                      v.date +
                      " · " +
                      v.value +
                      " " +
                      v.unitLabel +
                      " · " +
                      rangeText(v, "reference") +
                      " · " +
                      rangeText(v, "performance")
                    }
                    onClick={() => setActive(rows.length - 1 - i)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        setActive(rows.length - 1 - i);
                      }
                    }}
                  >
                    <title>
                      {v.date} · {v.provider} · {v.value} {v.unitLabel} · {rangeText(v, "reference")} ·{" "}
                      {rangeText(v, "performance")} {rangeText(v, "clinical")}
                    </title>
                    {prev?.exact != null && v.exact != null && prev.date !== v.date && (
                      <line
                        x1={x(i - 1)}
                        x2={x(i)}
                        y1={y(prev.exact)}
                        y2={y(v.exact)}
                        stroke="#203e32"
                        strokeWidth={2}
                      />
                    )}
                    {v.exact !== null && (
                      <circle
                        data-result=""
                        cx={x(i)}
                        cy={y(v.exact)}
                        r={v === r ? 5.5 : 4}
                        fill="#203e32"
                        stroke="white"
                        strokeWidth={1.5}
                      />
                    )}
                    <text x={x(i)} y={203} fontSize={11} textAnchor="middle" fill="#344e40">
                      {v.date.slice(5).replace("-", "/")}
                    </text>
                    <text x={x(i)} y={217} fontSize={11} textAnchor="middle" fill="#344e40">
                      {v.date.slice(0, 4)}
                    </text>
                    <rect
                      x={x(i) - step / 2}
                      width={step}
                      y={4}
                      height={221}
                      fill="transparent"
                      cursor="pointer"
                    />
                  </g>
                );
              })}
            </svg>
          </div>
          <p>
            Select a draw for its source and limits. Columns are spaced by draw. Only exact values have
            dots.
          </p>
        </div>
      ) : (
        <p className="lab-notice">Results are shown as reported. No exact numeric trend is available.</p>
      )}
      {rows.length > 1 && (
        <select
          aria-label="Inspect lab draw"
          value={active}
          onChange={(e) => setActive(Number(e.target.value))}
        >
          {visits.map((v, i) => (
            <option value={i} key={i}>
              {v.date} · {v.value} {v.unitLabel} · {v.provider}
            </option>
          ))}
        </select>
      )}
    </>
  );
}
