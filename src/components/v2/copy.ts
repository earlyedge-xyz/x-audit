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

export interface HeroStat {
  label: string;
  value: string;
  compare: string;
  tone: "good" | "bad" | "neutral";
}

type HeroInput = {
  target: { metrics: { medianViews: number | null; postsPerWeek: number } };
  competitor: { profile: { handle: string }; metrics: { medianViews: number | null; postsPerWeek: number } };
  lostReach: LostReach | null;
  rank: { rank: number; of: number } | null;
  scopeLabel: string;
};

const vs = (a: number | null, b: number | null): HeroStat["tone"] => (a == null || b == null ? "neutral" : a >= b ? "good" : "bad");

/** The four numbers at the top of the report: what it costs, then you vs the competitor, then your rank. */
export function heroStats(m: HeroInput): HeroStat[] {
  const t = m.target.metrics;
  const c = m.competitor.metrics;
  const ch = `@${m.competitor.profile.handle}`;
  const l = m.lostReach;
  return [
    l == null
      ? { label: "Views missing / month", value: "–", compare: "No benchmark yet", tone: "neutral" }
      : l.leading
        ? { label: "Views missing / month", value: "You lead", compare: `~${formatViews(l.targetMedian)} vs ~${formatViews(l.benchmark)} benchmark`, tone: "good" }
        : { label: "Views missing / month", value: `~${formatViews(l.perMonth)}`, compare: `vs ~${formatViews(l.benchmark)} / post benchmark`, tone: "bad" },
    {
      label: "Median views / post",
      value: t.medianViews == null ? "n/a" : formatViews(t.medianViews),
      compare: `${ch} ${c.medianViews == null ? "n/a" : formatViews(c.medianViews)}`,
      tone: vs(t.medianViews, c.medianViews),
    },
    { label: "Posts / week", value: t.postsPerWeek.toFixed(1), compare: `${ch} ${c.postsPerWeek.toFixed(1)}`, tone: vs(t.postsPerWeek, c.postsPerWeek) },
    { label: "Peer rank", value: m.rank ? `#${m.rank.rank} of ${m.rank.of}` : "–", compare: m.scopeLabel, tone: "neutral" },
  ];
}
