"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { CopyLinkButton } from "@/components/CopyLinkButton";
import { SiteHeader } from "@/components/SiteHeader";
import { CategoryBreakdown } from "@/components/report/CategoryBreakdown";
import { QuickWins } from "@/components/report/QuickWins";
import { ScoreRing } from "@/components/report/ScoreRing";
import { StickyCta } from "@/components/report/StickyCta";
import { V1Report, Section } from "@/components/report/V1Report";
import type { AuditStatus } from "@/lib/repositories/types";
import type { AuditV2Report } from "@/lib/audit/v2/schema";
import { AnalysisPlaceholder } from "./AnalysisPlaceholder";
import { CostSection } from "./CostSection";
import { sectionState } from "./copy";
import { ErrorPanel } from "./ErrorPanel";
import { GapList } from "./GapList";
import { HeroStats } from "./HeroStats";
import { PeerTable } from "./PeerTable";
import { PostCard } from "./PostCard";
import { postLookup } from "./postLookup";
import { ProfileCards } from "./ProfileCards";
import { ProgressLine } from "./ProgressLine";
import { Rewrites } from "./Rewrites";
import { SectionNav } from "./SectionNav";
import { SwitchCompetitor } from "./SwitchCompetitor";
import { TopicMap } from "./TopicMap";
import { ViewsChart } from "./ViewsChart";

export interface LiveState {
  status: AuditStatus;
  report: AuditV2Report;
  stageError: string | null;
}

const POLL_MS = 2500;
const NOT_ENOUGH = "Not enough recent posts to measure. We found no original posts with a view count from the last 30 days. If that's unexpected, check the handle is spelled right and the account is public.";

function SampleBanner({ target, competitor }: { target: string; competitor: string }) {
  return (
    <div role="note" className="mt-4 rounded-2xl border border-amber-400/40 bg-amber-400/10 px-5 py-4 text-sm text-amber-100">
      <strong className="font-semibold text-amber-300">Sample report, not real data.</strong> Live X analysis isn&apos;t switched on, so the
      numbers, posts and peers below are placeholders. They say nothing about @{target} or @{competitor}.
    </div>
  );
}

export function LiveReport({ id, initial, turnstileSiteKey }: { id: string; initial: LiveState; turnstileSiteKey: string | null }) {
  const [state, setState] = useState<LiveState>(initial);
  const [retrying, setRetrying] = useState(false);
  const [retryError, setRetryError] = useState<string | null>(null);
  const done = state.status === "complete" || state.status === "failed";

  useEffect(() => {
    if (done) return;
    let stop = false;
    const tick = async () => {
      try {
        const res = await fetch(`/api/audit/${id}/status`, { cache: "no-store" });
        if (res.ok && !stop) setState((await res.json()) as LiveState);
      } catch {
        /* keep polling */
      }
    };
    const t = setInterval(tick, POLL_MS);
    return () => {
      stop = true;
      clearInterval(t);
    };
  }, [id, done]);

  const r = state.report;
  const m = r.measured;
  const a = r.analysis;
  const posts = useMemo(() => (m ? postLookup(m) : new Map()), [m]);
  const target = r.targetHandle;
  const competitor = r.competitorHandle;

  if (r.fallback === "grok-only" && r.v1Report) {
    return (
      <V1Report
        report={r.v1Report}
        notice={
          <div role="note" className="mt-4 rounded-2xl border border-line bg-panel px-5 py-4 text-sm text-neutral-300">
            Live post metrics are temporarily unavailable, so this report was built from a live X search instead. Numbers are approximate.
          </div>
        }
      />
    );
  }

  async function retry() {
    setRetrying(true);
    setRetryError(null);
    const res = await fetch(`/api/audit/${id}/retry`, { method: "POST" }).catch(() => null);
    if (res?.ok) setState((s) => ({ ...s, status: "analyzing", stageError: null }));
    else setRetryError(((await res?.json().catch(() => null)) as { error?: { message?: string } } | null)?.error?.message ?? "Couldn't retry. Please try again.");
    setRetrying(false);
  }

  const state7 = sectionState(r);
  const failedEarly = state.status === "failed" && !m;
  const analysisFailed = state.status === "failed" && Boolean(m) && !a;
  const best = m?.target.posts.find((p) => p.id === m.target.metrics.bestPostId);
  const worst = m?.target.posts.find((p) => p.id === m.target.metrics.worstPostId);

  return (
    <div className="min-h-screen pb-40">
      <SiteHeader right={<CopyLinkButton />} />
      <main className="mx-auto w-full max-w-6xl px-5">
        {r.sample && <SampleBanner target={target} competitor={competitor} />}

        <section className="grid-bg mt-4 rounded-3xl border border-line bg-panel p-5 sm:p-10">
          <div className="flex flex-row items-start justify-between gap-4 md:items-center md:gap-8">
            <div className="min-w-0">
              <p className="font-mono text-xs uppercase tracking-widest text-muted">X account audit · last 30 days</p>
              <h1 className="mt-3 flex flex-wrap items-baseline gap-x-3 text-3xl font-bold tracking-tight [overflow-wrap:anywhere] sm:text-5xl">
                <a href={`https://x.com/${target}`} target="_blank" rel="noopener noreferrer" className="hover:text-accent">@{target}</a>
                <span className="text-neutral-500">vs</span>
                <a href={`https://x.com/${competitor}`} target="_blank" rel="noopener noreferrer" className="text-neutral-400 hover:text-accent">@{competitor}</a>
              </h1>
              {a ? <p className="mt-4 max-w-2xl text-lg leading-relaxed text-neutral-200">{a.summary}</p> : null}
              <div className="mt-4 flex flex-wrap items-center gap-2">
                {m?.rank && state7 !== "ready" && (
                  <span className="rounded-full border border-accent/50 px-3 py-1 font-mono text-xs text-accent">
                    #{m.rank.rank} of {m.rank.of} {m.scopeLabel}
                  </span>
                )}
                <span className="rounded border border-line px-1.5 py-0.5 font-mono text-xs uppercase tracking-wider text-muted">
                  {r.sample ? "Sample data" : "Measured from X"}
                </span>
              </div>
              <ProgressLine status={state.status} postsFound={m ? m.target.metrics.posts30d : null} />
            </div>
            {r.overallScore != null && r.grade ? <ScoreRing score={r.overallScore} grade={r.grade} responsive /> : null}
          </div>
          {m && state7 === "ready" && <HeroStats m={m} />}
          <ProfileCards target={target} competitor={competitor} measured={m} />
        </section>

        {failedEarly && <ErrorPanel message={state.stageError ?? "Something went wrong."} turnstileSiteKey={turnstileSiteKey} />}

        {analysisFailed && (
          <div className="mt-6 flex flex-col gap-3 rounded-2xl border border-warn/40 bg-warn/10 p-5 sm:flex-row sm:items-center sm:justify-between" role="alert">
            <p className="text-neutral-100">{state.stageError}</p>
            <div>
              <button type="button" onClick={retry} disabled={retrying} className="min-h-11 cursor-pointer rounded-full bg-accent px-5 py-2 text-sm font-semibold text-accent-ink transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-60">
                {retrying ? "Retrying…" : "Retry the analysis"}
              </button>
              {retryError && <p className="mt-1 text-sm text-danger">{retryError}</p>}
            </div>
          </div>
        )}

        {!m && !failedEarly && (
          <div className="mt-10">
            <AnalysisPlaceholder label="Pulling both accounts' posts and view counts…" />
          </div>
        )}

        {m && (
          <>
            <SectionNav
              items={[
                { id: "cost", label: "Cost" },
                { id: "chart", label: "Every post" },
                { id: "peers", label: "Peers" },
                { id: "gaps", label: "Gaps" },
                { id: "rewrites", label: "Rewrites" },
                { id: "topics", label: "Topics" },
                ...(a && r.categories
                  ? [
                      { id: "breakdown", label: "Score" },
                      { id: "quick-wins", label: "Quick wins" },
                    ]
                  : []),
              ]}
            />
            <Section id="cost" eyebrow="What it's costing you" title="Reach you're missing">
              {state7 === "empty" ? <p className="text-neutral-400">{NOT_ENOUGH}</p> : <CostSection m={m} />}
            </Section>

            <Section id="chart" eyebrow="Your last 30 days" title="Views on every post">
              {state7 === "empty" ? <p className="text-neutral-400">{NOT_ENOUGH}</p> : <ViewsChart m={m} />}
              {!a && (best || worst) && (
                <div className="mt-4 grid gap-3 md:grid-cols-2">
                  {best && <PostCard post={best} handle={m.target.profile.handle} tag="your best" highlight="best" />}
                  {worst && worst.id !== best?.id && <PostCard post={worst} handle={m.target.profile.handle} tag="your worst" highlight="worst" />}
                </div>
              )}
            </Section>

            <Section id="peers" eyebrow="Peer ranking" title="Where you stand">
              <PeerTable m={m} />
            </Section>

            <Section id="gaps" eyebrow="Gaps" title={a ? `${a.gaps.length} gaps costing you reach` : "Gaps"}>
              {a ? <GapList gaps={a.gaps} sizes={m.gapSizes} posts={posts} /> : !analysisFailed && <AnalysisPlaceholder label="Finding your gaps…" />}
            </Section>

            <Section id="rewrites" eyebrow="Before / after" title="Your weakest posts, rewritten">
              {a ? <Rewrites rewrites={a.rewrites} posts={posts} /> : !analysisFailed && <AnalysisPlaceholder label="Rewriting your weakest posts…" />}
            </Section>

            <Section id="topics" eyebrow="Topic map" title="Who owns which conversation">
              {a ? <TopicMap topics={a.topics} posts={posts} competitor={competitor} /> : !analysisFailed && <AnalysisPlaceholder label="Mapping topics…" />}
            </Section>

            {a && r.categories && (
              <>
                <Section id="breakdown" eyebrow="Score breakdown" title="Where your points went">
                  <CategoryBreakdown categories={r.categories} />
                </Section>
                <Section id="quick-wins" eyebrow="14-day quick wins" title="Ship these in the next two weeks">
                  <QuickWins wins={a.quickWins} />
                </Section>
              </>
            )}
          </>
        )}

        <div className="mt-14 grid gap-4 md:grid-cols-2">
          <SwitchCompetitor target={target} current={competitor} turnstileSiteKey={turnstileSiteKey} />
          <div className="flex flex-col justify-between gap-4 rounded-2xl border border-line bg-panel p-6">
            <div>
              <p className="font-semibold">Share this audit</p>
              <p className="text-sm text-muted">This report has a permanent link anyone can open.</p>
            </div>
            <div className="flex gap-3">
              <CopyLinkButton />
              <Link href="/" className="inline-flex min-h-11 items-center rounded-full border border-line px-4 py-2 text-sm font-medium transition-colors hover:border-neutral-500">
                Run another audit
              </Link>
            </div>
          </div>
        </div>

        <p className="mt-8 text-xs text-neutral-400">
          Numbers are measured from public X posts (original posts only; reposts excluded). Written analysis is AI-generated from those posts.
        </p>
      </main>
      <StickyCta target={target} />
    </div>
  );
}
