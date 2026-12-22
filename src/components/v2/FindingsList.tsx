import type { AnalysisSection, MeasuredSection } from "@/lib/audit/v2/schema";
import { Icon } from "./Icon";
import { PostCard } from "./PostCard";
import type { PostRef } from "./postLookup";

const SEVERITY_STYLE: Record<string, string> = {
  high: "border-danger/50 text-danger",
  medium: "border-warn/50 text-warn",
  low: "border-line text-muted",
  insight: "border-line text-muted",
};
const ORDER: Record<string, number> = { high: 0, medium: 1, low: 2, insight: 3 };

/** AI gap types a measured finding already covers (shown once, with the numbers). */
const COVERED_BY: Record<string, string> = { repostCrowding: "repostBloat", replies: "weakReplyDiscovery" };

interface Card {
  key: string;
  title: string;
  evidence: string;
  severity: "high" | "medium" | "low" | "insight";
  fix: string;
  refs: PostRef[];
  measured: boolean;
}

/** One list for "What's holding you back": measured findings first, then what the written analysis adds. */
export function buildCards(m: MeasuredSection, gaps: AnalysisSection["gaps"] | null, posts: Map<string, PostRef>): Card[] {
  const measured: Card[] = m.findings.map((f) => ({ key: f.type, title: f.title, evidence: f.evidence, severity: f.severity, fix: f.fix, refs: [], measured: true }));
  const have = new Set(m.findings.map((f) => f.type));
  const size = (type: string) => m.gapSizes.find((s) => s.type === type);
  const fromAi: Card[] = (gaps ?? [])
    .filter((g) => !(COVERED_BY[g.type] && have.has(COVERED_BY[g.type] as never)))
    .map((g, i) => ({
      key: `ai-${i}`,
      title: g.title,
      evidence: g.explanation,
      severity: g.type === "observation" ? "insight" : (size(g.type)?.severity ?? "medium"),
      fix: g.fix,
      refs: g.postIds.map((id) => posts.get(id)).filter((r): r is PostRef => Boolean(r)),
      measured: false,
    }));
  // Stable: measured before written within a severity.
  return [...measured, ...fromAi].sort((a, b) => ORDER[a.severity] - ORDER[b.severity]);
}

export function FindingsList({ cards }: { cards: Card[] }) {
  if (!cards.length) return <p className="rounded-2xl border border-line bg-panel p-5 text-neutral-300">No measured failure modes stand out. The data shows a healthy account.</p>;
  return (
    <ul className="grid gap-3">
      {cards.map((c, i) => (
        <li key={c.key}>
          <details className="group rounded-2xl border border-line bg-panel p-5" open={i === 0}>
            <summary className="flex cursor-pointer list-none flex-col gap-2 sm:flex-row sm:items-start sm:justify-between sm:gap-4 [&::-webkit-details-marker]:hidden">
              <h3 className="font-semibold">{c.title}</h3>
              <span className="flex shrink-0 items-center gap-2">
                <span className={"rounded-full border px-2.5 py-0.5 font-mono text-xs uppercase tracking-wider " + SEVERITY_STYLE[c.severity]}>{c.severity}</span>
                <Icon name="chevron" className="h-4 w-4 text-muted transition-transform duration-200 group-open:rotate-180" />
              </span>
            </summary>
            <p className="mt-2 text-sm leading-relaxed text-neutral-300">
              <span className="font-mono text-xs uppercase tracking-wider text-muted">{c.measured ? "Measured · " : "From your posts · "}</span>
              {c.evidence}
            </p>
            <p className="mt-3 rounded-lg bg-accent/10 px-3 py-2 text-sm text-neutral-100">
              <strong className="text-accent">Fix:</strong> {c.fix}
            </p>
            {c.refs.length > 0 && (
              <div className="mt-4 grid gap-3 md:grid-cols-2">
                {c.refs.map((r) => (
                  <PostCard key={r.post.id} post={r.post} handle={r.handle} tag={r.who === "you" ? undefined : r.who} />
                ))}
              </div>
            )}
          </details>
        </li>
      ))}
    </ul>
  );
}
