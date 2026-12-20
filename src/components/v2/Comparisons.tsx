import type { MeasuredSection } from "@/lib/audit/v2/schema";
import { pickComparisons } from "./compare";

/** Same colours as the views chart (validated on the dark panel). */
const YOU = "#84a91c";
const THEM = "#6f9cf5";

function Bar({ label, value, shown, max, color }: { label: string; value: number; shown: string; max: number; color: string }) {
  return (
    <div className="grid grid-cols-[minmax(0,7rem)_1fr_auto] items-center gap-3 text-sm">
      <span className="truncate font-mono text-xs text-neutral-300">{label}</span>
      <span className="h-2 overflow-hidden rounded-full bg-line" aria-hidden="true">
        <span className="block h-full rounded-full" style={{ width: `${Math.max(2, (value / max) * 100)}%`, background: color }} />
      </span>
      <span className="w-14 text-right font-mono tabular-nums text-white">{shown}</span>
    </div>
  );
}

export function Comparisons({ m }: { m: MeasuredSection }) {
  const items = pickComparisons(m.target, m.competitor);
  if (!items.length) return <p className="text-neutral-400">Not enough numbers on both accounts to compare yet.</p>;
  const you = `@${m.target.profile.handle}`;
  const them = `@${m.competitor.profile.handle}`;
  return (
    <ol className="grid gap-4 md:grid-cols-3">
      {items.map((c) => (
        <li key={c.key} className="flex flex-col rounded-2xl border border-line bg-panel p-5">
          <p className="font-mono text-xs uppercase tracking-wider text-muted">{c.label}</p>
          <p className={"mt-2 flex-1 text-lg font-semibold leading-snug " + (c.leader === "them" ? "text-white" : c.leader === "you" ? "text-accent" : "text-neutral-200")}>
            {c.headline}
          </p>
          <div className="mt-5 space-y-2">
            <Bar label={you} value={c.youValue} shown={c.you} max={Math.max(c.youValue, c.themValue)} color={YOU} />
            <Bar label={them} value={c.themValue} shown={c.them} max={Math.max(c.youValue, c.themValue)} color={THEM} />
          </div>
        </li>
      ))}
    </ol>
  );
}
