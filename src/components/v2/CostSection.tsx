"use client";

import { useState } from "react";
import { projectReach } from "@/lib/metrics/benchmark";
import type { MeasuredSection } from "@/lib/audit/v2/schema";
import { costHeadline, formatViews } from "./copy";

const GAP_COPY: Record<string, (pct: number) => string> = {
  hooks: (p) => `Your typical post gets ${p}% fewer views than your own best quarter of posts.`,
  cadence: (p) => `You post ${p}% less often than the peer median.`,
  replies: (p) => `You reply ${p}% less than the peer median.`,
  repostCrowding: (p) => `${p}% of your feed is reposts, which earn you no views of your own.`,
};

export function CostSection({ m }: { m: MeasuredSection }) {
  const t = m.target.metrics;
  // null = untouched: projections start from today's exact rhythm, so the delta starts at 0.
  const [ppwSet, setPpw] = useState<number | null>(null);
  const [rpdSet, setRpd] = useState<number | null>(null);
  const ppw = ppwSet ?? Math.round(t.postsPerWeek);
  const repliesKnown = t.repliesPerDay != null;
  const rpd = rpdSet ?? Math.round(t.repliesPerDay ?? 0);
  const l = m.lostReach;
  const proj = projectReach(t, {
    postsPerWeek: ppwSet ?? t.postsPerWeek,
    repliesPerDay: repliesKnown && rpdSet != null ? rpdSet : (t.repliesPerDay ?? 0),
  });
  const maxPpw = Math.max(7, Math.ceil(t.postsPerWeek * 3));
  const topGaps = [...m.gapSizes].filter((g) => GAP_COPY[g.type] && g.shortfall > 0).sort((a, b) => b.shortfall - a.shortfall).slice(0, 3);

  return (
    <div className="grid gap-4 lg:grid-cols-[1.3fr_1fr]">
      <div className="rounded-2xl border border-line bg-panel p-6">
        {l ? (
          (() => {
            const c = costHeadline(l, m.benchmark, m.scopeLabel);
            return (
              <>
                <p className={"text-3xl font-bold tracking-tight sm:text-4xl " + (l.leading ? "text-accent" : "text-white")}>{c.headline}</p>
                <p className="mt-3 leading-relaxed text-neutral-300">{c.maths}</p>
                {l.leading && topGaps.length > 0 && (
                  <ul className="mt-4 space-y-1 text-sm text-neutral-300">
                    <li className="font-semibold text-white">Where you still leave reach on the table:</li>
                    {topGaps.map((g) => (
                      <li key={g.type}>• {GAP_COPY[g.type](Math.round(g.shortfall * 100))}</li>
                    ))}
                  </ul>
                )}
              </>
            );
          })()
        ) : (
          <p className="text-neutral-300">We need a benchmark to price the gap. There aren&apos;t enough measured peers or competitor posts yet.</p>
        )}
      </div>

      <div className="rounded-2xl border border-line bg-panel p-6">
        <p className="font-semibold">What if you changed your rhythm?</p>
        <label className="mt-4 block text-sm text-neutral-300" htmlFor="ppw">
          Posts per week: <strong className="font-mono text-white">{ppw}</strong> <span className="text-muted">(now {t.postsPerWeek.toFixed(1)})</span>
        </label>
        <input id="ppw" type="range" min={0} max={maxPpw} step={1} value={ppw} onChange={(e) => setPpw(Number(e.target.value))} className="mt-2 w-full accent-[var(--color-accent)]" />
        {repliesKnown && (
          <>
            <label className="mt-4 block text-sm text-neutral-300" htmlFor="rpd">
              Replies per day: <strong className="font-mono text-white">{rpd}</strong> <span className="text-muted">(now {(t.repliesPerDay ?? 0).toFixed(1)})</span>
            </label>
            <input id="rpd" type="range" min={0} max={20} step={1} value={rpd} onChange={(e) => setRpd(Number(e.target.value))} className="mt-2 w-full accent-[var(--color-accent)]" />
          </>
        )}
        <p className="mt-5 text-2xl font-bold tabular-nums" aria-live="polite">
          {Math.round(proj.deltaVsToday) >= 0 ? "+" : "−"}
          {formatViews(Math.abs(Math.round(proj.deltaVsToday)))} <span className="text-base font-normal text-muted">views / month vs today</span>
        </p>
        <details className="mt-2 text-xs text-muted">
          <summary className="cursor-pointer">How this is worked out</summary>
          <p className="mt-1">
            Posts per week × 4.3 × your median views per post ({t.medianViews == null ? "n/a" : formatViews(t.medianViews)})
            {repliesKnown ? <> + replies per day × 30 × your median views per reply ({t.medianReplyViews == null ? "n/a" : formatViews(t.medianReplyViews)})</> : null}, compared with the same sum at today&apos;s rhythm.
          </p>
        </details>
      </div>
    </div>
  );
}
