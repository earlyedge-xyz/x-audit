import type { MeasuredSection } from "@/lib/audit/v2/schema";
import { formatViews } from "./copy";
import { PeerGroupCredit } from "./DefiLlama";

type Row = { handle: string; name: string | null; median: number | null; perWeek: number; you?: boolean; competitor?: boolean; suggested?: boolean };

export function PeerTable({ m, sample = false }: { m: MeasuredSection; sample?: boolean }) {
  const rows: Row[] = [
    { handle: m.target.profile.handle, name: m.target.profile.displayName, median: m.target.metrics.medianViews, perWeek: m.target.metrics.postsPerWeek, you: true },
    { handle: m.competitor.profile.handle, name: m.competitor.profile.displayName, median: m.competitor.metrics.medianViews, perWeek: m.competitor.metrics.postsPerWeek, competitor: true },
    ...m.peers.list.filter((p) => p.handle.toLowerCase() !== m.competitor.profile.handle.toLowerCase()).map((p) => ({ handle: p.handle, name: p.displayName, median: p.medianViews, perWeek: p.postsPerWeek })),
    ...m.peers.suggested.map((p) => ({ handle: p.handle, name: p.displayName, median: p.medianViews, perWeek: p.postsPerWeek, suggested: true })),
  ].sort((a, b) => (b.median ?? -1) - (a.median ?? -1));
  // Number only the accounts the rank is computed over (you + peers), so it matches the badge.
  const competitorIsPeer = m.peers.list.some((p) => p.handle.toLowerCase() === m.competitor.profile.handle.toLowerCase());
  const ranked = (r: Row) => (!r.competitor || competitorIsPeer) && (!r.suggested || Boolean(m.benchmark.includesSuggested));
  const top = Math.max(1, ...rows.map((r) => r.median ?? 0));
  let n = 0;
  const numbers = rows.map((r) => (ranked(r) && r.median != null ? ++n : null));

  return (
    <div>
      <p className="mb-4 text-neutral-300">
        {m.rank ? (
          <>
            You rank <strong className="text-white">{m.rank.rank} of {m.rank.of}</strong> {m.scopeLabel} for median views per post
            {m.peers.scope === "category" ? " (any chain, not enough on yours)" : ""}.
          </>
        ) : m.peers.list.length ? (
          <>Compared with {m.scopeLabel}.</>
        ) : (
          <>We don&apos;t track enough {m.scopeLabel} yet, so this compares you with your competitor{m.peers.suggested.length ? " and suggested peers" : ""}.</>
        )}
      </p>
      <div className="-mt-3 mb-4">
        <PeerGroupCredit m={m} sample={sample} />
      </div>
      <div className="overflow-x-auto rounded-2xl border border-line">
        <table className="w-full min-w-[480px] text-sm">
          <thead className="bg-panel font-mono text-xs uppercase tracking-widest text-muted">
            <tr>
              <th className="px-4 py-3 text-left font-normal">#</th>
              <th className="px-4 py-3 text-left font-normal">Account</th>
              <th className="px-4 py-3 text-right font-normal">Median views / post</th>
              <th className="px-4 py-3 text-right font-normal">Posts / week</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={r.handle} className={"border-t border-line " + (r.you ? "bg-accent/10" : "")}>
                <td className="px-4 py-2.5 font-mono text-muted">{numbers[i] ?? "–"}</td>
                <td className="px-4 py-2.5">
                  <a href={`https://x.com/${r.handle}`} target="_blank" rel="noopener noreferrer" className={r.you ? "font-semibold text-accent" : "hover:text-accent"}>
                    @{r.handle}
                  </a>
                  {r.you && <span className="ml-2 font-mono text-xs text-accent">you</span>}
                  {r.competitor && <span className="ml-2 font-mono text-xs text-muted">competitor</span>}
                  {r.suggested && <span className="ml-2 font-mono text-xs text-warn">suggested peer</span>}
                </td>
                <td className="px-4 py-2.5">
                  <div className="flex items-center justify-end gap-3">
                    {r.median != null && (
                      <span className="hidden h-1.5 w-28 overflow-hidden rounded-full bg-line sm:block" aria-hidden="true">
                        <span
                          className={"block h-full rounded-full " + (r.you ? "bg-accent" : r.competitor ? "bg-[#6f9cf5]" : "bg-neutral-500")}
                          style={{ width: `${Math.max(2, (r.median / top) * 100)}%` }}
                        />
                      </span>
                    )}
                    <span className="w-14 text-right font-mono tabular-nums">{r.median == null ? "n/a" : formatViews(r.median)}</span>
                  </div>
                </td>
                <td className="px-4 py-2.5 text-right font-mono tabular-nums">{r.perWeek.toFixed(1)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {m.peers.suggested.length > 0 && (
        <p className="mt-2 text-xs text-muted">Suggested peers were picked automatically for this report and haven&apos;t been reviewed by EarlyEdge.</p>
      )}
    </div>
  );
}
