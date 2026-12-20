import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { CopyLinkButton } from "@/components/CopyLinkButton";
import { SiteHeader } from "@/components/SiteHeader";
import { BenchmarkTable } from "@/components/report/BenchmarkTable";
import { CategoryBreakdown } from "@/components/report/CategoryBreakdown";
import { ExactMetricsPanel } from "@/components/report/ExactMetricsPanel";
import { IssueCards } from "@/components/report/IssueCards";
import { QuickWins } from "@/components/report/QuickWins";
import { ScoreRing } from "@/components/report/ScoreRing";
import { StickyCta } from "@/components/report/StickyCta";
import { AuditReportSchema } from "@/lib/audit/schema";
import { getAuditRepository } from "@/lib/repositories";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = Promise<{ id: string }>;

const loadAudit = cache(async (id: string) => {
  if (!/^[a-z0-9]{6,32}$/i.test(id)) return null;
  const stored = await getAuditRepository().getAuditById(id);
  if (!stored) return null;
  const parsed = AuditReportSchema.safeParse(stored.report);
  if (!parsed.success) {
    console.error(`[audit/${id}] stored report failed validation`, parsed.error.issues.slice(0, 3));
    return null;
  }
  return { ...stored, report: parsed.data };
});

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { id } = await params;
  const audit = await loadAudit(id);
  if (!audit) return { title: "Audit not found | EarlyEdge" };
  const r = audit.report;
  const title = `@${r.target.handle} scored ${r.overallScore}/100 vs @${r.competitor.handle} | EarlyEdge X Audit`;
  return {
    title,
    description: r.summary,
    openGraph: { title, description: r.summary, type: "article" },
    twitter: { card: "summary_large_image", title, description: r.summary },
  };
}

function Section({ id, eyebrow, title, children }: { id: string; eyebrow: string; title: string; children: React.ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="mt-14">
      <p className="font-mono text-xs uppercase tracking-widest text-accent">{eyebrow}</p>
      <h2 id={`${id}-title`} className="mb-5 mt-1 text-2xl font-bold tracking-tight sm:text-3xl">
        {title}
      </h2>
      {children}
    </section>
  );
}

export default async function AuditPage({ params }: { params: Params }) {
  const { id } = await params;
  const audit = await loadAudit(id);
  if (!audit) notFound();

  const r = audit.report;
  const target = r.target.handle;
  const competitor = r.competitor.handle;
  const generated = new Date(r.generatedAt);
  const isSample = r.provider === "mock";
  const unverifiedProfiles = r.verification ? !r.verification.profilesVerified : false;

  return (
    <div className="min-h-screen pb-40">
      <SiteHeader right={<CopyLinkButton />} />

      <main className="mx-auto w-full max-w-6xl px-5">
        {isSample && (
          <div
            role="note"
            className="mt-4 rounded-2xl border border-amber-400/40 bg-amber-400/10 px-5 py-4 text-sm text-amber-100"
          >
            <strong className="font-semibold text-amber-300">Sample report, not real data.</strong> Live X analysis
            isn&apos;t switched on yet, so the scores, follower counts, bios and posts below are placeholders. They
            say nothing about @{target} or @{competitor}.
          </div>
        )}

        {/* Header */}
        <section className="grid-bg mt-4 rounded-3xl border border-line bg-panel p-6 sm:p-10">
          <div className="flex flex-col gap-8 md:flex-row md:items-center md:justify-between">
            <div className="min-w-0">
              <p className="font-mono text-xs uppercase tracking-widest text-muted">X account audit</p>
              <h1 className="mt-3 flex flex-wrap items-baseline gap-x-3 text-3xl font-bold tracking-tight [overflow-wrap:anywhere] sm:text-5xl">
                <a href={`https://x.com/${target}`} target="_blank" rel="noopener noreferrer" className="hover:text-accent">
                  @{target}
                </a>
                <span className="text-neutral-600">vs</span>
                <a
                  href={`https://x.com/${competitor}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-neutral-400 hover:text-accent"
                >
                  @{competitor}
                </a>
              </h1>
              <p className="mt-4 max-w-2xl text-lg leading-relaxed text-neutral-200">{r.summary}</p>
              <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2 font-mono text-xs text-muted">
                <time dateTime={r.generatedAt}>
                  Audited{" "}
                  {generated.toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" })} UTC
                </time>
                <span className="rounded border border-line px-1.5 py-0.5 uppercase tracking-wider">
                  {isSample ? "Sample data" : r.metricsMode === "exact" ? "Exact metrics" : "Qualitative · live X search"}
                </span>
              </div>
            </div>
            <ScoreRing score={r.overallScore} grade={r.grade} />
          </div>

          <dl className="mt-8 grid gap-3 border-t border-line pt-6 text-sm sm:grid-cols-2">
            {[r.target, r.competitor].map((p, i) => (
              <div key={p.handle} className="rounded-xl border border-line bg-ink/60 p-4">
                <dt className="font-mono text-[11px] uppercase tracking-widest text-muted">{i === 0 ? "You" : "Competitor"}</dt>
                <dd className="mt-1">
                  <span className="font-semibold">{p.displayName ?? `@${p.handle}`}</span>
                  {p.followersApprox ? (
                    <span className="ml-2 text-muted">{p.followersApprox} followers</span>
                  ) : (
                    unverifiedProfiles && <span className="ml-2 text-muted">Followers: not verified</span>
                  )}
                  {p.bio ? (
                    <p className="mt-1 text-neutral-400">&ldquo;{p.bio}&rdquo;</p>
                  ) : (
                    unverifiedProfiles && (
                      <p className="mt-1 text-neutral-500 italic">Bio couldn&apos;t be verified from live X data.</p>
                    )
                  )}
                  {p.postingPattern && <p className="mt-1 text-neutral-500">{p.postingPattern}</p>}
                </dd>
              </div>
            ))}
          </dl>
        </section>

        <Section id="breakdown" eyebrow="Score breakdown" title="Where your points went">
          <CategoryBreakdown categories={r.categories} />
        </Section>

        <Section id="issues" eyebrow="What's hurting you" title={`${r.issues.length} things costing you reach`}>
          <IssueCards issues={r.issues} flagUnlinked={Boolean(r.verification)} />
        </Section>

        <Section id="benchmark" eyebrow="Competitor benchmark" title={`You vs @${competitor}`}>
          <BenchmarkTable rows={r.benchmark} target={target} competitor={competitor} />
        </Section>

        {r.metricsMode === "exact" && r.exactMetrics && (
          <Section id="metrics" eyebrow="Exact metrics" title="The numbers">
            <ExactMetricsPanel metrics={r.exactMetrics} target={target} competitor={competitor} />
          </Section>
        )}

        <Section id="quick-wins" eyebrow="14-day quick wins" title="Ship these in the next two weeks">
          <QuickWins wins={r.quickWins} />
        </Section>

        <div className="mt-14 flex flex-col items-start justify-between gap-4 rounded-2xl border border-line bg-panel p-6 sm:flex-row sm:items-center">
          <div>
            <p className="font-semibold">Share this audit</p>
            <p className="text-sm text-muted">This report has a permanent link anyone can open.</p>
          </div>
          <div className="flex gap-3">
            <CopyLinkButton />
            <Link href="/" className="rounded-full border border-line px-4 py-2 text-sm font-medium hover:border-neutral-500">
              Run another audit
            </Link>
          </div>
        </div>

        <p className="mt-8 text-xs text-neutral-600">
          AI-generated from public X data{r.model ? ` (${r.provider} · ${r.model})` : ""}. Scores are directional, not exact
          engagement metrics.
        </p>
      </main>

      <StickyCta target={target} />
    </div>
  );
}
