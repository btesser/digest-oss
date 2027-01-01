import type { Macro } from "@/lib/dashboard";
import { colors, numbers } from "@/lib/dashboard";

export function MacroBars({ metric, values }: { metric: Macro; values: (number | undefined)[] }) {
  const max = Math.max(...numbers(values), 1);
  return (
    <span aria-hidden="true" className="macro-bars" style={{ color: colors[metric] }}>
      {values.map((v, i) => (
        <i
          key={i}
          style={{
            height: v === undefined ? "2px" : Math.max(8, (100 * v) / max) + "%",
            background: v === undefined ? "#d9dfd5" : "currentColor",
          }}
        />
      ))}
    </span>
  );
}
