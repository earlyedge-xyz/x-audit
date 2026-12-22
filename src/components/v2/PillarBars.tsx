import type { AccountScore } from "@/lib/score/pillars";
import { PILLARS } from "@/lib/score/pillars";
import { Icon } from "./Icon";
import { THEM_COLOR, YOU_COLOR } from "./ScoreGauge";

const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

/** The 5 pillars (20 pts each): your bar, the competitor's marker; open a row for the parts behind it. */
export function PillarBars({ you, them, target, competitor }: { you: AccountScore; them: AccountScore | null; target: string; competitor: string }) {
  return (
    <div>
      <div className="mb-3 flex flex-wrap gap-x-5 gap-y-1 font-mono text-xs text-muted">
        <span className="flex items-center gap-1.5">
          <span className="h-2 w-4 rounded-sm" style={{ background: YOU_COLOR }} aria-hidden="true" />@{target} (you)
        </span>
        {them && (
          <span className="flex items-center gap-1.5">
            <span className="h-3 w-1 rounded-sm" style={{ background: THEM_COLOR }} aria-hidden="true" />@{competitor}
          </span>
        )}
      </div>
      <ul className="grid gap-2">
        {PILLARS.map((def) => {
          const p = you.pillars.find((x) => x.key === def.key)!;
          const t = them?.pillars.find((x) => x.key === def.key) ?? null;
          return (
            <li key={def.key}>
              <details className="group rounded-xl border border-line bg-ink/40 px-4 py-3">
                <summary className="grid cursor-pointer list-none grid-cols-[1fr_auto] items-center gap-x-3 gap-y-2 sm:grid-cols-[minmax(0,13rem)_1fr_7.5rem] [&::-webkit-details-marker]:hidden">
                  <span className="truncate text-sm text-neutral-200" title={def.blurb}>
                    {def.label}
                  </span>
                  <span className="relative col-span-2 row-start-2 h-2.5 rounded-full bg-line sm:col-span-1 sm:row-start-auto" title={`You ${fmt(p.score)} / 20${t ? ` · @${competitor} ${fmt(t.score)} / 20` : ""}`}>
                    <span className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${Math.max(2, (p.score / p.max) * 100)}%`, background: YOU_COLOR }} />
                    {t && (
                      <span
                        className="absolute -top-1 h-[18px] w-1 -translate-x-1/2 rounded-sm ring-2 ring-[var(--color-panel)]"
                        style={{ left: `${(t.score / t.max) * 100}%`, background: THEM_COLOR }}
                        aria-hidden="true"
                      />
                    )}
                  </span>
                  <span className="flex items-center justify-end gap-2 font-mono text-xs tabular-nums">
                    <span className="text-white">{fmt(p.score)}</span>
                    {t && <span className="text-muted">vs {fmt(t.score)}</span>}
                    <Icon name="chevron" className="h-3.5 w-3.5 text-muted transition-transform group-open:rotate-180" />
                  </span>
                </summary>
                <div className="mt-3 border-t border-line pt-3 text-sm">
                  <p className="text-muted">{def.blurb}.</p>
                  <table className="mt-2 w-full text-left">
                    <thead className="font-mono text-xs text-muted">
                      <tr>
                        <th className="py-1 font-normal">Measure</th>
                        <th className="py-1 text-right font-normal">You</th>
                        {t && <th className="py-1 text-right font-normal">@{competitor}</th>}
                      </tr>
                    </thead>
                    <tbody>
                      {[...new Set([...p.parts.map((x) => x.label), ...(t?.parts.map((x) => x.label) ?? [])])].map((label) => {
                        const mine = p.parts.find((x) => x.label === label);
                        const theirs = t?.parts.find((x) => x.label === label);
                        const cell = (x: typeof mine) => (x ? <>{x.value} <span className="text-muted">· {fmt(x.points)}/{x.max}</span></> : <span className="text-muted">n/a</span>);
                        return (
                          <tr key={label} className="border-t border-line/60">
                            <td className="py-1.5 pr-2 text-neutral-300">{label}</td>
                            <td className="py-1.5 text-right font-mono text-xs tabular-nums">{cell(mine)}</td>
                            {t && <td className="py-1.5 text-right font-mono text-xs tabular-nums">{cell(theirs)}</td>}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                  {p.notes.map((n) => (
                    <p key={n} className="mt-2 text-xs text-muted">
                      {n}
                    </p>
                  ))}
                </div>
              </details>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
