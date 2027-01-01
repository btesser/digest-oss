"use client";
import { useState } from "react";
import { Check, Loader2 } from "lucide-react";
import {
  CartesianGrid,
  ComposedChart,
  Line,
  Bar,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  ReferenceLine,
} from "recharts";
import type { DashboardDay } from "@/lib/dashboard";
import type { Strategy } from "@/lib/strategy-schema";

export type Section = "Overview" | "Strategy" | "Sensitivities" | "Nutrients" | "Body";
export type Save = (next: Strategy) => Promise<void>;
export type StrategyProps = {
  history: DashboardDay[];
  days: DashboardDay[];
  strategy: Strategy;
  save: Save;
  openDay: (day: string) => void;
  go: (section: Section) => void;
  today: string;
  end: string;
};
export const label = (d: string) =>
  new Date(d + "T12:00Z").toLocaleDateString("en-US", { timeZone: "UTC", month: "short", day: "numeric" });
export const num = (v?: number, digits = 0) =>
  v == null ? "—" : v.toLocaleString("en-US", { maximumFractionDigits: digits });
export const signed = (n: number, digits = 1) => (n > 0 ? "+" : "") + num(n, digits);
export function SaveButton({
  children,
  save,
  disabled = false,
  secondary = false,
}: {
  children: React.ReactNode;
  save: () => Promise<void>;
  disabled?: boolean;
  secondary?: boolean;
}) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  return (
    <>
      <button
        type="button"
        className={"btn " + (secondary ? "secondary" : "primary")}
        disabled={busy || disabled}
        onClick={async () => {
          setBusy(true);
          setError("");
          try {
            await save();
          } catch (e) {
            setError((e as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy ? <Loader2 size={15} className="spin" /> : <Check size={15} />} {children}
      </button>
      {error && <p role="alert">{error}</p>}
    </>
  );
}
export function Meter({ share, color }: { share: number; color?: string }) {
  return (
    <span aria-hidden="true" className="st-meter">
      <i style={{ width: Math.max(0, Math.min(100, share * 100)) + "%", backgroundColor: color }} />
    </span>
  );
}
type Point = { day: string; observed?: number; trend?: number; target?: number; partial?: number };
export function HistoryChart({
  data,
  units,
  openDay,
  bar = false,
  goal,
  trendLabel = "7-day average",
}: {
  data: Point[];
  units: string;
  openDay: (day: string) => void;
  bar?: boolean;
  goal?: number;
  trendLabel?: string;
}) {
  const tick = { fontSize: 11, fill: "#596b61" };
  if (!data.some((d) => d.observed !== undefined || d.partial !== undefined || d.trend !== undefined))
    return <p className="nd-empty">No readings in this period.</p>;
  return (
    <div className="st-chart">
      <ResponsiveContainer width="100%" height="100%" minWidth={0}>
        <ComposedChart
          data={data}
          margin={{ left: -12, top: 10, right: 15, bottom: 0 }}
          onClick={(s) => {
            const day = data[Number(s.activeTooltipIndex)]?.day;
            if (day) openDay(day);
          }}
        >
          <CartesianGrid vertical={false} stroke="#e7e9e0" strokeDasharray="4 4" />
          <XAxis
            dataKey="day"
            tickFormatter={label}
            tick={tick}
            tickLine={false}
            axisLine={false}
            minTickGap={32}
          />
          <YAxis
            tick={tick}
            axisLine={false}
            tickLine={false}
            domain={bar ? [0, "auto"] : ["auto", "auto"]}
            width={58}
            tickFormatter={(v) => num(v, 1)}
          />
          <Tooltip
            labelFormatter={(v) => label(String(v))}
            contentStyle={{ borderRadius: 10, borderColor: "#dde6da", fontSize: 12 }}
            formatter={(v) => num(Number(v), units === "kcal" ? 0 : 2) + " " + units}
          />
          {bar ? (
            <Bar
              dataKey="observed"
              name="Logged"
              fill="#8caf95"
              radius={[4, 4, 0, 0]}
              isAnimationActive={false}
            />
          ) : (
            <Line
              type="linear"
              dataKey="observed"
              name="Measured"
              stroke="transparent"
              dot={{ r: 3, fill: "#92afa8", strokeWidth: 0 }}
              isAnimationActive={false}
            />
          )}
          {bar && (
            <Bar
              dataKey="partial"
              name="Excluded subtotal"
              fill="#d0bb9c"
              radius={[4, 4, 0, 0]}
              isAnimationActive={false}
            />
          )}
          {goal !== undefined && (
            <ReferenceLine y={goal} stroke="#b47749" strokeDasharray="5 4" ifOverflow="extendDomain" />
          )}
          <Line
            type="linear"
            dataKey="trend"
            name={trendLabel}
            dot={{ r: 1.8 }}
            stroke="#235f50"
            strokeWidth={2.6}
            isAnimationActive={false}
          />
          <Line
            type="stepAfter"
            dataKey="target"
            name="Target"
            dot={false}
            stroke="#996833"
            strokeWidth={1.7}
            strokeDasharray="5 3"
            isAnimationActive={false}
          />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}
