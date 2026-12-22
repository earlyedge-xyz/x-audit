import type { Fundamentals, MeasuredSection } from "@/lib/audit/v2/schema";
import { formatViews, shortDate } from "./copy";
import { Icon } from "./Icon";

/** We show DefiLlama data with their permission, on condition every use is credited with a link. */
export const DEFILLAMA_URL = "https://defillama.com";
export const projectUrl = (slug: string) => `${DEFILLAMA_URL}/protocol/${encodeURIComponent(slug)}`;

/** "$908M", "$1.8B", "$420K" */
export function formatUsd(n: number): string {
  if (n >= 1e9) return `$${(n / 1e9).toFixed(1).replace(/\.0$/, "")}B`;
  if (n >= 1e6) return `$${n >= 1e8 ? Math.round(n / 1e6) : (n / 1e6).toFixed(1).replace(/\.0$/, "")}M`;
  if (n >= 1e3) return `$${Math.round(n / 1e3)}K`;
  return `$${Math.round(n)}`;
}

/** The credit line. Render it next to every DefiLlama-derived value. */
export function DefiLlamaCredit({ slug, sample = false }: { slug?: string; sample?: boolean }) {
  return (
    <p className="text-xs text-muted">
      {sample ? "Sample numbers. Live reports use data from " : "Data: "}
      <a href={slug && !sample ? projectUrl(slug) : DEFILLAMA_URL} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-0.5 text-neutral-200 underline decoration-neutral-600 underline-offset-2 hover:text-accent">
        DefiLlama
        <Icon name="external" className="h-3 w-3" />
        <span className="sr-only"> (opens in a new tab)</span>
      </a>
    </p>
  );
}

/** Credit for a peer group chosen from the project's DefiLlama category. Renders nothing otherwise. */
export function PeerGroupCredit({ m, sample = false }: { m: Pick<MeasuredSection, "classification">; sample?: boolean }) {
  if (m.classification.source !== "defillama") return null;
  return (
    <p className="text-xs text-muted">
      Peer group from this project&apos;s category on{" "}
      <a href={DEFILLAMA_URL} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-0.5 text-neutral-200 underline decoration-neutral-600 underline-offset-2 hover:text-accent">
        DefiLlama
        <Icon name="external" className="h-3 w-3" />
        <span className="sr-only"> (opens in a new tab)</span>
      </a>
      {sample ? " (sample)" : ""}
    </p>
  );
}

/** Shown as a main issue when X reach trails on-chain size by 2+ places. */
export const attentionLags = (f: Fundamentals) => f.viewsRank.rank - f.tvlRank.rank >= 2;

export function FundamentalsCard({ f, target, scopeLabel, sample = false }: { f: Fundamentals; target: string; scopeLabel: string; sample?: boolean }) {
  return (
    <div className="rounded-2xl border border-warn/40 bg-warn/5 p-5 sm:p-6">
      <p className="font-mono text-xs uppercase tracking-wider text-warn">Fundamentals vs attention</p>
      <p className="mt-2 text-xl font-bold tracking-tight sm:text-2xl">Your product is ahead of your posts</p>
      <p className="mt-2 leading-relaxed text-neutral-300">
        Among {f.tvlRank.of} {scopeLabel} with DefiLlama data, {f.project.name} is <strong className="text-white">#{f.tvlRank.rank} by TVL</strong> ({formatUsd(f.tvl)}) but
        @{target} is <strong className="text-white">#{f.viewsRank.rank} by median views per post</strong> on X. The product is winning; the feed isn&apos;t telling people.
      </p>
      <p className="mt-3 rounded-lg bg-accent/10 px-3 py-2 text-sm text-neutral-100">
        <strong className="text-accent">Fix:</strong> Post the numbers DefiLlama already shows: TVL milestones, what drove them, and how you compare.
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1">
        <DefiLlamaCredit slug={f.project.slug} sample={sample} />
        {f.matchedBy === "handle" && <p className="text-xs text-muted">Matched to DefiLlama&apos;s &ldquo;{f.project.name}&rdquo; by X handle.</p>}
      </div>
    </div>
  );
}

/** TVL vs views table for the "all the data" section. */
export function FundamentalsTable({ f, sample = false }: { f: Fundamentals; sample?: boolean }) {
  return (
    <div>
      <div className="overflow-x-auto rounded-2xl border border-line">
        <table className="w-full min-w-[480px] text-sm">
          <thead className="bg-panel font-mono text-xs uppercase tracking-widest text-muted">
            <tr>
              <th className="px-4 py-3 text-left font-normal">Account</th>
              <th className="px-4 py-3 text-left font-normal">DefiLlama project</th>
              <th className="px-4 py-3 text-right font-normal">TVL</th>
              <th className="px-4 py-3 text-right font-normal">Median views / post</th>
            </tr>
          </thead>
          <tbody>
            {f.rows.map((r) => (
              <tr key={r.handle} className={"border-t border-line " + (r.you ? "bg-accent/10" : "")}>
                <td className={"px-4 py-2.5 " + (r.you ? "font-semibold text-accent" : "")}>@{r.handle}</td>
                <td className="px-4 py-2.5">
                  {sample ? (
                    r.project
                  ) : (
                    <a href={projectUrl(r.slug)} target="_blank" rel="noopener noreferrer" className="hover:text-accent hover:underline">
                      {r.project}
                    </a>
                  )}
                </td>
                <td className="px-4 py-2.5 text-right font-mono tabular-nums">{formatUsd(r.tvl)}</td>
                <td className="px-4 py-2.5 text-right font-mono tabular-nums">{formatViews(r.medianViews)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-2">
        <DefiLlamaCredit sample={sample} />
      </div>
    </div>
  );
}

/** Whether a report shows anything that came from DefiLlama. */
export const usesDefiLlama = (m: Pick<MeasuredSection, "fundamentals" | "classification">) => Boolean(m.fundamentals) || m.classification.source === "defillama";

/** Footer line naming every data source the report used. */
export function ReportSources({ m, sample = false }: { m: Pick<MeasuredSection, "fundamentals" | "classification"> | null; sample?: boolean }) {
  const llama = m && usesDefiLlama(m);
  return (
    <div className="mt-8 space-y-1 text-xs text-neutral-400">
      <p>Numbers are measured from public X posts (original posts only; reposts excluded). Written analysis is AI-generated from those posts.</p>
      {llama && (
        <p>
          {sample ? "Sample report: the TVL figures are made up. Live reports use TVL and protocol categories from " : m.fundamentals ? "TVL and protocol categories from " : "Protocol category from "}
          <a href={DEFILLAMA_URL} target="_blank" rel="noopener noreferrer" className="text-neutral-200 underline decoration-neutral-600 underline-offset-2 hover:text-accent">
            DefiLlama
          </a>
          {m.fundamentals && !sample ? `, fetched ${shortDate(m.fundamentals.fetchedAt)}` : ""}.
        </p>
      )}
    </div>
  );
}
