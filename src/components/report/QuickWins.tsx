import type { QuickWin } from "@/lib/audit/schema";

export function QuickWins({ wins }: { wins: QuickWin[] }) {
  return (
    <ol className="grid gap-3">
      {wins.map((w, i) => (
        <li key={i} className="flex gap-4 rounded-2xl border border-line bg-panel p-5">
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-accent font-mono text-sm font-bold text-accent-ink">{i + 1}</span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <h3 className="font-semibold">{w.title}</h3>
              <span className="font-mono text-xs text-muted">{w.timing}</span>
            </div>
            <p className="mt-1 text-sm leading-relaxed text-neutral-300">{w.detail}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}
