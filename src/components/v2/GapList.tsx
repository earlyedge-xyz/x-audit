import type { AnalysisSection, MeasuredSection } from "@/lib/audit/v2/schema";
import { Icon } from "./Icon";
import { PostCard } from "./PostCard";
import type { PostRef } from "./postLookup";

const SEVERITY_STYLE: Record<string, string> = {
  high: "border-danger/50 text-danger",
  medium: "border-warn/50 text-warn",
  low: "border-line text-muted",
};

export function GapList({ gaps, sizes, posts }: { gaps: AnalysisSection["gaps"]; sizes: MeasuredSection["gapSizes"]; posts: Map<string, PostRef> }) {
  const size = (type: string) => sizes.find((s) => s.type === type);
  const order = { high: 0, medium: 1, low: 2 } as Record<string, number>;
  const sorted = [...gaps].sort((a, b) => (order[size(a.type)?.severity ?? "z"] ?? 3) - (order[size(b.type)?.severity ?? "z"] ?? 3));
  return (
    <div className="grid gap-3">
      {sorted.map((g, i) => {
        const s = g.type === "observation" ? null : size(g.type);
        const refs = g.postIds.map((id) => posts.get(id)).filter((r): r is PostRef => Boolean(r));
        return (
          <details key={i} className="group rounded-2xl border border-line bg-panel p-5" open={i === 0}>
            <summary className="flex cursor-pointer list-none flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4 [&::-webkit-details-marker]:hidden">
              <div>
                <h3 className="font-semibold">{g.title}</h3>
                <p className="mt-1 text-sm leading-relaxed text-neutral-300">{g.explanation}</p>
              </div>
              <div className="flex shrink-0 flex-row flex-wrap items-center gap-3 sm:flex-col sm:items-end sm:gap-2">
                {s ? (
                  <span className={"rounded-full border px-2.5 py-0.5 font-mono text-xs uppercase tracking-wider " + SEVERITY_STYLE[s.severity]}>
                    {s.severity} · {Math.round(s.shortfall * 100)}% short
                  </span>
                ) : (
                  <span className="rounded-full border border-line px-2.5 py-0.5 font-mono text-xs uppercase tracking-wider text-muted">observation</span>
                )}
                {refs.length > 0 && (
                  <span className="inline-flex items-center gap-1 font-mono text-xs text-muted">
                    <span className="group-open:hidden">Show {refs.length} posts</span>
                    <span className="hidden group-open:inline">Hide posts</span>
                    <Icon name="chevron" className="h-3.5 w-3.5 transition-transform duration-200 group-open:rotate-180" />
                  </span>
                )}
              </div>
            </summary>
            <p className="mt-3 rounded-lg bg-accent/10 px-3 py-2 text-sm text-neutral-100">
              <strong className="text-accent">Fix:</strong> {g.fix}
            </p>
            {refs.length > 0 && (
              <div className="mt-4 grid gap-3 md:grid-cols-2">
                {refs.map((r) => (
                  <PostCard key={r.post.id} post={r.post} handle={r.handle} tag={r.who === "you" ? undefined : r.who} />
                ))}
              </div>
            )}
          </details>
        );
      })}
    </div>
  );
}
