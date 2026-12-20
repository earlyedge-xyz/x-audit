import type { MeasuredSection } from "@/lib/audit/v2/schema";
import { GAP_COPY } from "./copy";

const SEVERITY_STYLE: Record<string, string> = {
  high: "border-danger/50 text-danger",
  medium: "border-warn/50 text-warn",
  low: "border-line text-muted",
};

/** Issues straight from the measured numbers, shown before (or without) the written analysis. */
export function MeasuredIssues({ m }: { m: MeasuredSection }) {
  const issues = [...m.gapSizes].filter((g) => GAP_COPY[g.type] && g.shortfall > 0).sort((a, b) => b.shortfall - a.shortfall);
  if (!issues.length) return null;
  return (
    <ul className="grid gap-3">
      {issues.map((g) => (
        <li key={g.type} className="flex flex-col gap-2 rounded-2xl border border-line bg-panel p-5 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-neutral-100">{GAP_COPY[g.type](Math.round(g.shortfall * 100))}</p>
          <span className={"w-fit shrink-0 rounded-full border px-2.5 py-0.5 font-mono text-xs uppercase tracking-wider " + SEVERITY_STYLE[g.severity]}>{g.severity}</span>
        </li>
      ))}
    </ul>
  );
}
