"use client";
import { ArrowUpRight, Scale, Utensils, Wheat } from "lucide-react";
import { expenditure, factor, smoothed } from "@/lib/strategy";
import { compareExposure, groupNames } from "@/lib/sensitivities";
import { num, signed, label, type StrategyProps } from "./strategy-shared";

export function StrategyOverview({ days, history, today, strategy, go }: StrategyProps) {
  const analysis = expenditure(history, strategy, today);
  const latest = smoothed(history).findLast((d) => d.trend != null);
  const unit = strategy.unit;
  const scale = factor(unit);
  const scores = Array.from(new Set([...strategy.watch, ...groupNames])).map((name) =>
    compareExposure(days, name, "severity", 1, strategy, today),
  );
  const valid = scores.filter((c) => c.diff != null);
  const seen = days.filter((d) => d.values.meals).length;
  const text =
    analysis.estimate == null
      ? "Building history"
      : analysis.reliable
        ? num(analysis.estimate) + " kcal"
        : "Provisional";
  return (
    <section className="st-overview" aria-label="Nutrition highlights">
      <button onClick={() => go("Strategy")}>
        <span>
          <Utensils size={15} />
          Maintenance <ArrowUpRight size={14} />
        </span>
        <strong>{text}</strong>
        <small>
          {analysis.used} intake days · {analysis.weights} weight days
        </small>
      </button>
      <button onClick={() => go("Body")}>
        <span>
          <Scale size={15} />
          Weight trend <ArrowUpRight size={14} />
        </span>
        <strong>
          {latest?.trend != null ? num(latest.trend * scale, 1) + " " + unit : "Log a weight"}
        </strong>
        <small>
          {latest ? "7-day avg · " + label(latest.day) : "Requires 3 weigh-ins in a week"}
          {analysis.rate != null ? " · " + signed(analysis.rate * scale, 2) + " " + unit + "/wk" : ""}
        </small>
      </button>
      <button onClick={() => go("Sensitivities")}>
        <span>
          <Wheat size={15} />
          Food sensitivities <ArrowUpRight size={14} />
        </span>
        <strong>{valid.length ? valid.length + " comparisons" : "Track a food"}</strong>
        <small>
          {seen} food days · {strategy.watch.length} pinned · next-day ratings
        </small>
      </button>
    </section>
  );
}
