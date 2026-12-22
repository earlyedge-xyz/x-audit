"use client";

import { useState } from "react";
import { projectReach } from "@/lib/metrics/projection";
import type { MeasuredSection } from "@/lib/audit/v2/schema";
import { costHeadline, formatViews, GAP_COPY } from "./copy";
import { PeerGroupCredit } from "./DefiLlama";

/** What the gap costs, in views a month, with the maths in one line. */
export function CostBanner({ m }: { m: MeasuredSection }) {
  const l = m.lostReach;
  if (!l) {
    return (
      <div className="rounded-2xl border border-line bg-panel p-5 text-neutral-300">
        We need a benchmark to price the gap. There aren&apos;t enough measured peers or competitor posts yet.
      </div>
    );
  }
  const c = costHeadline(l, m.benchmark, m.scopeLabel);
  const topGaps = [...m.gapSizes].filter((g) => GAP_COPY[g.type] && g.shortfall > 0).sort((a, b) => b.shortfall - a.shortfall).slice(0, 3);
  return (
    <div className={"rounded-2xl border p-5 sm:p-6 " + (l.leading ? "border-accent/40 bg-accent/5" : "border-danger/40 bg-danger/5")}>
      <p className={"text-2xl font-bold tracking-tight sm:text-3xl " + (l.leading ? "text-accent" : "text-white")}>{c.headline}</p>
      <p className="mt-2 leading-relaxed text-neutral-300">{c.maths}</p>
      {m.benchmark.basis === "peers" && (
        <div className="mt-2">
          <PeerGroupCredit m={m} />
        </div>
      )}
      {l.leading && topGaps.length > 0 && (
        <ul className="mt-3 space-y-1 text-sm text-neutral-300">
          <li className="font-semibold text-white">Where you still leave reach on the table:</li>
          {topGaps.map((g) => (
            <li key={g.type}>• {GAP_COPY[g.type](Math.round(g.shortfall * 100))}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Sliders: what posting and replying more (or less) would do to monthly views. */
export function RhythmCalculator({ m }: { m: MeasuredSection }) {
  const t = m.target.metrics;
  // null = untouched: projections start from today's exact rhythm, so the delta starts at 0.
  const [ppwSet, setPpw] = useState<number | null>(null);
  const [rpdSet, setRpd] = useState<number | null>(null);
  const ppw = ppwSet ?? Math.round(t.postsPerWeek);
  const repliesKnown = t.repliesPerDay != null;
  const rpd = rpdSet ?? Math.round(t.repliesPerDay ?? 0);
  const proj = projectReach(t, {
    postsPerWeek: ppwSet ?? t.postsPerWeek,
    repliesPerDay: repliesKnown && rpdSet != null ? rpdSet : (t.repliesPerDay ?? 0),
  });
  const maxPpw = Math.max(7, Math.ceil(t.postsPerWeek * 3));

  return (
    <div className="rounded-2xl border border-line bg-panel p-6">
      <p className="font-semibold">What if you changed your rhythm?</p>
      <label className="mt-4 block text-sm text-neutral-300" htmlFor="ppw">
        Posts per week: <strong className="font-mono text-white">{ppw}</strong> <span className="text-muted">(now {t.postsPerWeek.toFixed(1)})</span>
      </label>
      <input id="ppw" type="range" min={0} max={maxPpw} step={1} value={ppw} onChange={(e) => setPpw(Number(e.target.value))} className="mt-2 w-full cursor-pointer accent-[var(--color-accent)]" />
      {repliesKnown && (
        <>
          <label className="mt-4 block text-sm text-neutral-300" htmlFor="rpd">
            Replies per day: <strong className="font-mono text-white">{rpd}</strong> <span className="text-muted">(now {(t.repliesPerDay ?? 0).toFixed(1)})</span>
          </label>
          <input id="rpd" type="range" min={0} max={20} step={1} value={rpd} onChange={(e) => setRpd(Number(e.target.value))} className="mt-2 w-full cursor-pointer accent-[var(--color-accent)]" />
        </>
      )}
      <p className="mt-5 text-2xl font-bold tabular-nums" aria-live="polite">
        {Math.round(proj.deltaVsToday) >= 0 ? "+" : "−"}
        {formatViews(Math.abs(Math.round(proj.deltaVsToday)))} <span className="text-base font-normal text-muted">views / month vs today</span>
      </p>
      <details className="mt-2 text-xs text-muted">
        <summary>How this is worked out</summary>
        <p className="mt-1">
          Posts per week × 4.3 × your median views per post ({t.medianViews == null ? "n/a" : formatViews(t.medianViews)})
          {repliesKnown ? <> + replies per day × 30 × your median views per reply ({t.medianReplyViews == null ? "n/a" : formatViews(t.medianReplyViews)})</> : null}, compared with the same sum at today&apos;s rhythm.
        </p>
      </details>
    </div>
  );
}
