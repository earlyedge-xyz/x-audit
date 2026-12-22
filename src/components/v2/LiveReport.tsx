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
import { Comparisons, quietCompetitor } from "./Comparisons";
import { Affiliates, FormatRoi, ReplyGame } from "./DataSections";
import { buildCards, FindingsList } from "./FindingsList";
import { PillarBars } from "./PillarBars";
import { ScoreGauge } from "./ScoreGauge";
import { CostBanner, RhythmCalculator } from "./CostSection";
import { attentionLags, FundamentalsCard, FundamentalsTable, ReportSources } from "./DefiLlama";
import { sectionState } from "./copy";
import { ErrorPanel } from "./ErrorPanel";
import { Icon } from "./Icon";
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

export function LiveReport({ id, initial, turnstileSiteKey, suggestions }: { id: string; initial: LiveState; turnstileSiteKey: string | null; suggestions: string[] }) {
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

  // A link to a section inside the folded "all the data" block opens it first.
  useEffect(() => {
    const open = () => {
      const el = window.location.hash ? document.getElementById(window.location.hash.slice(1)) : null;
      const box = el?.closest("details");
      if (el && box && !box.open) {
        box.open = true;
        el.scrollIntoView();
      }
    };
    open();
    window.addEventListener("hashchange", open);
    return () => window.removeEventListener("hashchange", open);
  }, []);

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
          <div className="flex flex-col items-start justify-between gap-6 md:flex-row md:items-center md:gap-8">
            <div className="min-w-0">
              <p className="font-mono text-xs uppercase tracking-widest text-muted">X account audit · last 30 days</p>
              <h1 className="mt-3 flex flex-wrap items-baseline gap-x-3 text-3xl font-bold tracking-tight [overflow-wrap:anywhere] sm:text-5xl">
                <a href={`https://x.com/${target}`} target="_blank" rel="noopener noreferrer" className="hover:text-accent">@{target}</a>{" "}
                <span className="text-neutral-500">vs</span>{" "}
                <a href={`https://x.com/${competitor}`} target="_blank" rel="noopener noreferrer" className="text-neutral-400 hover:text-accent">@{competitor}</a>
              </h1>
              {a ? <p className="mt-4 max-w-2xl text-lg leading-relaxed text-neutral-200">{a.summary}</p> : null}
              <div className="mt-4 flex flex-wrap items-center gap-2">
                <span className="rounded border border-line px-1.5 py-0.5 font-mono text-xs uppercase tracking-wider text-muted">
                  {r.sample ? "Sample data" : "Measured from X"}
                </span>
                {m?.scores && <span className="font-mono text-xs text-muted">5 pillars, 100 pts, follower-normalised</span>}
              </div>
              <ProgressLine status={state.status} postsFound={m ? m.target.metrics.posts30d : null} />
            </div>
            {m?.scores ? (
              <div className="shrink-0">
                <ScoreGauge you={m.scores.target} them={m.scores.competitor} competitor={competitor} />
              </div>
            ) : r.overallScore != null && r.grade ? (
              <ScoreRing score={r.overallScore} grade={r.grade} responsive />
            ) : null}
          </div>
          {m?.scores && (
            <div className="mt-8 border-t border-line pt-6">
              <PillarBars you={m.scores.target} them={m.scores.competitor} target={target} competitor={competitor} />
            </div>
          )}
        </section>

        {failedEarly && <ErrorPanel message={state.stageError ?? "Something went wrong."} suggestions={suggestions} turnstileSiteKey={turnstileSiteKey} />}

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
                { id: "issues", label: "Main issues" },
                { id: "versus", label: `vs @${competitor}` },
                { id: "rewrites", label: "Rewrites" },
                ...(a ? [{ id: "quick-wins", label: "Quick wins" }] : []),
                { id: "data", label: "All the data" },
              ]}
            />

            <Section id="issues" eyebrow="Main issues" title={a ? `What's holding @${target} back` : "What's holding you back"}>
              {state7 === "empty" ? (
                <p className="text-neutral-400">{NOT_ENOUGH}</p>
              ) : (
                <div className="grid gap-4">
                  <CostBanner m={m} />
                  {m.fundamentals && attentionLags(m.fundamentals) && (
                    <FundamentalsCard f={m.fundamentals} target={target} scopeLabel={m.scopeLabel} sample={r.sample} />
                  )}
                  <FindingsList cards={buildCards(m, a?.gaps ?? null, posts)} />
                  {!a && !analysisFailed && <AnalysisPlaceholder label="Reading your posts for what the numbers can't show: hooks, topics, rhythm…" />}
                </div>
              )}
            </Section>

            <Section id="versus" eyebrow={quietCompetitor(m) ? `You vs the peer top quarter (@${competitor} barely posted)` : `You vs @${competitor}`} title="The 3 numbers that stand out">
              {state7 === "empty" ? <p className="text-neutral-400">{NOT_ENOUGH}</p> : <Comparisons m={m} />}
            </Section>

            <Section id="rewrites" eyebrow="Before / after" title="Your weakest posts, rewritten">
              {a ? <Rewrites rewrites={a.rewrites} posts={posts} /> : !analysisFailed && <AnalysisPlaceholder label="Rewriting your weakest posts…" />}
            </Section>

            {a && (
              <Section id="quick-wins" eyebrow="14-day quick wins" title="Ship these in the next two weeks">
                <QuickWins wins={a.quickWins} />
              </Section>
            )}

            <details id="data" className="group mt-14 scroll-mt-20 rounded-2xl border border-line bg-panel">
              <summary className="flex min-h-11 list-none items-center justify-between gap-4 p-5 sm:p-6 [&::-webkit-details-marker]:hidden">
                <span>
                  <span className="block text-lg font-semibold">
                    <span className="group-open:hidden">See all the data</span>
                    <span className="hidden group-open:inline">Hide the data</span>
                  </span>
                  <span className="mt-1 block text-sm text-muted">Profiles, reach calculator, reply game, affiliates, format ROI, views on every post, peer ranking{m.fundamentals ? ", TVL vs reach" : ""}, topic map{r.categories ? ", score breakdown" : ""}</span>
                </span>
                <Icon name="chevron" className="h-5 w-5 text-muted transition-transform duration-200 group-open:rotate-180" />
              </summary>
              <div className="border-t border-line px-5 pb-8 sm:px-6">
                <Section id="accounts" eyebrow="The two accounts" title="Profiles">
                  <ProfileCards target={target} competitor={competitor} measured={m} />
                </Section>
                {state7 !== "empty" && (
                  <Section id="calculator" eyebrow="What if" title="Change your rhythm, see the views">
                    <RhythmCalculator m={m} />
                  </Section>
                )}

                <Section id="reply-game" eyebrow="Reply game" title="Reply game breakdown">
                  <ReplyGame m={m} />
                </Section>

                <Section id="affiliates" eyebrow="Affiliates & ecosystem" title="Affiliated accounts">
                  <Affiliates m={m} />
                </Section>

                <Section id="formats" eyebrow="Format ROI & spike dependency" title="Which formats earn views">
                  {state7 === "empty" ? <p className="text-neutral-400">{NOT_ENOUGH}</p> : <FormatRoi m={m} />}
                </Section>

                <Section id="chart" eyebrow="Your last 30 days" title="Views on every post">
                  {state7 === "empty" ? <p className="text-neutral-400">{NOT_ENOUGH}</p> : <ViewsChart m={m} />}
                  {(best || worst) && (
                    <div className="mt-4 grid gap-3 md:grid-cols-2">
                      {best && <PostCard post={best} handle={m.target.profile.handle} tag="your best" highlight="best" />}
                      {worst && worst.id !== best?.id && <PostCard post={worst} handle={m.target.profile.handle} tag="your worst" highlight="worst" />}
                    </div>
                  )}
                </Section>

                <Section id="peers" eyebrow="Peer ranking" title="Where you stand">
                  <PeerTable m={m} sample={r.sample} />
                </Section>

                {m.fundamentals && (
                  <Section id="fundamentals" eyebrow="Fundamentals vs attention" title="On-chain size vs X reach">
                    <FundamentalsTable f={m.fundamentals} sample={r.sample} />
                  </Section>
                )}

                <Section id="topics" eyebrow="Topic map" title="Who owns which conversation">
                  {a ? <TopicMap topics={a.topics} posts={posts} competitor={competitor} /> : !analysisFailed && <AnalysisPlaceholder label="Mapping topics…" />}
                </Section>

                {a && r.categories && (
                  <Section id="breakdown" eyebrow="Score breakdown" title="Where your points went">
                    <CategoryBreakdown categories={r.categories} />
                  </Section>
                )}
              </div>
            </details>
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

        <ReportSources m={m ?? null} sample={r.sample} />
      </main>
      <StickyCta target={target} />
    </div>
  );
}
