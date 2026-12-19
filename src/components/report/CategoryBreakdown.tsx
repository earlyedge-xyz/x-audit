import type { ScoredCategory } from "@/lib/audit/schema";
import { scoreColor } from "./ScoreRing";

export function CategoryBreakdown({ categories }: { categories: ScoredCategory[] }) {
  return (
    <div className="grid gap-4 md:grid-cols-2">
      {categories.map((c) => (
        <article key={c.key} className="rounded-2xl border border-line bg-panel p-5">
          <div className="flex items-baseline justify-between gap-4">
            <h3 className="font-semibold">{c.label}</h3>
            <span className="font-mono text-sm tabular-nums">
              <span className="text-lg font-bold text-white">{Math.round(c.points)}</span>
              <span className="text-muted">/{c.weight} pts</span>
            </span>
          </div>
          <div className="mt-3 h-2 overflow-hidden rounded-full bg-line" aria-hidden>
            <div className="h-full rounded-full" style={{ width: `${c.score}%`, background: scoreColor(c.score) }} />
          </div>
          <p className="mt-3 text-sm leading-relaxed text-neutral-300">{c.verdict}</p>
        </article>
      ))}
    </div>
  );
}
