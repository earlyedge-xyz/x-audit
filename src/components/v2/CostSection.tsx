"use client";

import { useState } from "react";
import { projectReach } from "@/lib/metrics/projection";
import type { MeasuredSection } from "@/lib/audit/v2/schema";
import { costHeadline, formatViews } from "./copy";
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
  return (
    <div className={"rounded-2xl border p-5 sm:p-6 " + (l.leading ? "border-accent/40 bg-accent/5" : "border-danger/40 bg-danger/5")}>
      <p className={"text-2xl font-bold tracking-tight sm:text-3xl " + (l.leading ? "text-accent" : "text-white")}>{c.headline}</p>
      <p className="mt-2 leading-relaxed text-neutral-300">{c.maths}</p>
      {m.benchmark.basis === "peers" && (
        <div className="mt-2">
          <PeerGroupCredit m={m} />
        </div>
      )}
    </div>
  );
}

/**
 * The slider starting point: replace reposts with original posts, and lift replies to the peer top
 * quarter. If neither adds anything, a 25% (at least +1) posting lift, so the projection is never +0 on load.
 */
export function recommendedRhythm(m: Pick<MeasuredSection, "target" | "peerQuartiles">): { postsPerWeek: number; repliesPerDay: number; why: string[] } {
  const t = m.target.metrics;
  const why: string[] = [];
  const reposts = t.reposts30d ?? (t.repostShare != null && t.repostShare < 1 ? Math.round((t.repostShare / (1 - t.repostShare)) * t.posts30d) : 0);
  const repostsPerWeek = Math.round((reposts / 30) * 7);
  let ppw = Math.round(t.postsPerWeek);
  if (repostsPerWeek >= 1) {
    ppw += repostsPerWeek;
    why.push(`swap your ~${repostsPerWeek} repost${repostsPerWeek === 1 ? "" : "s"} a week for original posts`);
  }
  // Never below today's rate (the slider moves in 0.1 steps).
  let rpd = Math.round((t.repliesPerDay ?? 0) * 10) / 10;
  const peerTop = m.peerQuartiles?.repliesPerDay?.p75 ?? null;
  if (t.repliesPerDay != null && t.medianReplyViews && peerTop != null && peerTop > t.repliesPerDay + 0.5) {
    rpd = Math.ceil(peerTop);
    why.push(`reply ${rpd} times a day, the peer top quarter`);
  }
  if (!why.length) {
    ppw = Math.round(t.postsPerWeek + Math.max(1, t.postsPerWeek * 0.25));
    why.push(`post ${ppw} times a week (+25%)`);
  }
  return { postsPerWeek: ppw, repliesPerDay: rpd, why };
}

/** Sliders: what posting and replying more (or less) would do to monthly views. Starts at the recommended target. */
export function RhythmCalculator({ m }: { m: MeasuredSection }) {
  const t = m.target.metrics;
  const rec = recommendedRhythm(m);
  const [ppw, setPpw] = useState<number>(rec.postsPerWeek);
  const repliesKnown = t.repliesPerDay != null;
  const [rpd, setRpd] = useState<number>(rec.repliesPerDay);
  const proj = projectReach(t, { postsPerWeek: ppw, repliesPerDay: repliesKnown ? rpd : (t.repliesPerDay ?? 0) });
  const isRec = ppw === rec.postsPerWeek && rpd === rec.repliesPerDay;
  const maxPpw = Math.max(7, Math.ceil(t.postsPerWeek * 3), rec.postsPerWeek + 3);

  return (
    <div className="rounded-2xl border border-line bg-panel p-6">
      <p className="font-semibold">What if you changed your rhythm?</p>
      <p className="mt-1 text-sm text-neutral-300">
        {isRec ? "Set to our recommended target: " : "Recommended target: "}
        {rec.why.join(", and ")}.{" "}
        {!isRec && (
          <button type="button" onClick={() => { setPpw(rec.postsPerWeek); setRpd(rec.repliesPerDay); }} className="cursor-pointer text-accent underline underline-offset-2">
            Back to it
          </button>
        )}
      </p>
      <label className="mt-4 block text-sm text-neutral-300" htmlFor="ppw">
        Posts per week: <strong className="font-mono text-white">{ppw}</strong> <span className="text-muted">(now {t.postsPerWeek.toFixed(1)})</span>
      </label>
      <input id="ppw" type="range" min={0} max={maxPpw} step={1} value={ppw} onChange={(e) => setPpw(Number(e.target.value))} className="mt-2 w-full cursor-pointer accent-[var(--color-accent)]" />
      {repliesKnown && (
        <>
          <label className="mt-4 block text-sm text-neutral-300" htmlFor="rpd">
            Replies per day: <strong className="font-mono text-white">{rpd.toFixed(1)}</strong> <span className="text-muted">(now {(t.repliesPerDay ?? 0).toFixed(1)})</span>
          </label>
          <input id="rpd" type="range" min={0} max={Math.max(20, Math.ceil(rec.repliesPerDay) + 5)} step={0.1} value={rpd} onChange={(e) => setRpd(Number(e.target.value))} className="mt-2 w-full cursor-pointer accent-[var(--color-accent)]" />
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
