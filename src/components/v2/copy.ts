import type { AuditV2Report, MeasuredSection } from "@/lib/audit/v2/schema";

type Benchmark = MeasuredSection["benchmark"];
type LostReach = NonNullable<MeasuredSection["lostReach"]>;

const trim = (s: string) => s.replace(/\.0$/, "");

/** 842, 6.7K, 19K, 355K, 1.3M */
export function formatViews(n: number): string {
  const v = Math.max(0, n);
  if (v < 1000) return String(Math.round(v));
  if (v < 100_000) return `${trim((v / 1000).toFixed(1))}K`;
  if (Math.round(v / 1000) < 1000) return `${Math.round(v / 1000)}K`;
  return `${trim((v / 1_000_000).toFixed(1))}M`;
}

function nameList(handles: string[], max = 5): string {
  const shown = handles.slice(0, max).map((h) => `@${h}`).join(", ");
  return handles.length > max ? `${shown}, …` : shown;
}

export function costHeadline(l: LostReach, b: Benchmark, scopeLabel: string): { headline: string; maths: string } {
  if (l.leading) {
    return {
      headline: `You lead ${scopeLabel} on views per post`,
      maths: `You get ~${formatViews(l.targetMedian)} views per post; ${benchmarkLabel(b).toLowerCase()} get${b.basis === "competitor" ? "s" : ""} ~${formatViews(l.benchmark)}.`,
    };
  }
  const tail = `You get ${formatViews(l.targetMedian)}. × ${l.posts30d} posts this month ≈ ${formatViews(l.perMonth)} views missing.`;
  if (b.basis === "competitor") {
    return {
      headline: `~${formatViews(l.perMonth)} views missing every month`,
      maths: `Compared with @${b.handles[0] ?? "your competitor"} (not enough peers yet): they get ~${formatViews(l.benchmark)} views per post. ${tail}`,
    };
  }
  const who = b.handles.length ? `: ${nameList(b.handles)}` : "";
  const suggested = b.includesSuggested ? ", including suggested peers" : "";
  return {
    headline: `~${formatViews(l.perMonth)} views missing every month`,
    maths: `Leaders among ${scopeLabel} get ~${formatViews(l.benchmark)} views per post (top quarter of ${b.peerCount} accounts${suggested}${who}). ${tail}`,
  };
}

export function benchmarkLabel(b: Benchmark): string {
  if (b.basis === "peers") return `Top quarter of ${b.peerCount} peers${b.peerCount < 5 ? ` (based on ${b.peerCount} peers)` : ""}`;
  if (b.basis === "competitor") return `@${b.handles[0] ?? "competitor"} (stand-in: not enough peers yet)`;
  return "No benchmark yet";
}

/** Whether the measured sections can be drawn: not yet, not enough posts, or ready. */
export function sectionState(r: Pick<AuditV2Report, "measured">): "pending" | "empty" | "ready" {
  if (!r.measured) return "pending";
  const m = r.measured.target.metrics;
  return m.posts30d === 0 || m.medianViews == null ? "empty" : "ready";
}

export function shortDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
}

/** One-line description of each measured gap, given the shortfall in percent. */
export const GAP_COPY: Record<string, (pct: number) => string> = {
  hooks: (p) => `Your typical post gets ${p}% fewer views than your own best quarter of posts.`,
  cadence: (p) => `You post ${p}% less often than the peer median.`,
  replies: (p) => `You reply ${p}% less than the peer median.`,
  repostCrowding: (p) => `${p}% of your feed is reposts, which earn you no views of your own.`,
};
