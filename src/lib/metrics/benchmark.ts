import { median, percentile } from "./account";
import type { AccountMetrics } from "./types";

export interface PeerMetrics {
  handle: string;
  displayName: string | null;
  curated: boolean;
  metrics: AccountMetrics;
}

export interface Benchmark {
  /** Views per post that "leaders" get. null when there is nothing to compare against. */
  value: number | null;
  basis: "peers" | "competitor" | "none";
  peerCount: number;
  /** Handles the benchmark is built from (named in the report). */
  handles: string[];
}

export const MIN_BENCHMARK_PEERS = 3;
const MONTH_WEEKS = 4.3;

const hasMedian = (p: PeerMetrics): p is PeerMetrics & { metrics: { medianViews: number } } =>
  typeof p.metrics.medianViews === "number";

/** Top quarter (75th percentile) of curated peers' median views; competitor as a labelled stand-in under 3 peers. */
export function computeBenchmark(curatedPeers: PeerMetrics[], competitor: AccountMetrics | null, competitorHandle?: string): Benchmark {
  const usable = curatedPeers.filter((p) => p.curated && hasMedian(p));
  if (usable.length >= MIN_BENCHMARK_PEERS) {
    return {
      value: percentile(usable.map((p) => p.metrics.medianViews as number), 0.75),
      basis: "peers",
      peerCount: usable.length,
      handles: usable.map((p) => p.handle),
    };
  }
  if (competitor && typeof competitor.medianViews === "number") {
    return { value: competitor.medianViews, basis: "competitor", peerCount: usable.length, handles: competitorHandle ? [competitorHandle] : [] };
  }
  return { value: null, basis: "none", peerCount: usable.length, handles: [] };
}

export interface LostReach {
  perMonth: number;
  leading: boolean;
  benchmark: number;
  targetMedian: number;
  posts30d: number;
}

export function computeLostReach(target: AccountMetrics, b: Benchmark): LostReach | null {
  if (b.value == null || target.medianViews == null) return null;
  const gap = Math.max(0, b.value - target.medianViews);
  return {
    perMonth: Math.round(gap * target.posts30d),
    leading: target.medianViews >= b.value,
    benchmark: b.value,
    targetMedian: target.medianViews,
    posts30d: target.posts30d,
  };
}

/** 1-based rank of the target among itself + peers by median views per post. */
export function peerRank(target: AccountMetrics, peers: PeerMetrics[]): { rank: number; of: number } | null {
  if (target.medianViews == null) return null;
  const usable = peers.filter(hasMedian);
  if (!usable.length) return null;
  const ahead = usable.filter((p) => p.metrics.medianViews > target.medianViews!).length;
  return { rank: ahead + 1, of: usable.length + 1 };
}

export type GapType = "hooks" | "cadence" | "replies" | "repostCrowding" | "topics";
export type Severity = "high" | "medium" | "low";
export interface GapSize {
  type: GapType;
  /** 0..1: how far short of the reference the account is. */
  shortfall: number;
  severity: Severity;
}

export function severityFor(shortfall: number): Severity {
  if (shortfall >= 0.5) return "high";
  if (shortfall >= 0.2) return "medium";
  return "low";
}

function shortfall(yours: number | null, theirs: number | null): number {
  if (yours == null || theirs == null || theirs <= 0) return 0;
  return Math.max(0, Math.min(1, 1 - yours / theirs));
}

const gap = (type: GapType, s: number): GapSize => ({ type, shortfall: s, severity: severityFor(s) });

/** The measurable gap types (topics are sized after analysis). */
export function measuredGapSizes(target: AccountMetrics, peers: PeerMetrics[]): GapSize[] {
  const peerCadence = median(peers.map((p) => p.metrics.postsPerWeek));
  // Peers without reply data (e.g. from the weekly refresh) are left out, never counted as 0.
  const peerReplies = median(peers.map((p) => p.metrics.repliesPerDay).filter((v): v is number => v != null));
  return [
    gap("hooks", shortfall(target.medianViews, target.p75Views)),
    gap("cadence", shortfall(target.postsPerWeek, peerCadence)),
    ...(target.repliesPerDay != null && peerReplies != null ? [gap("replies", shortfall(target.repliesPerDay, peerReplies))] : []),
    gap("repostCrowding", Math.max(0, Math.min(1, target.repostShare ?? 0))),
  ];
}

function monthlyReach(postsPerWeek: number, repliesPerDay: number, m: AccountMetrics): number {
  return postsPerWeek * MONTH_WEEKS * (m.medianViews ?? 0) + repliesPerDay * 30 * (m.medianReplyViews ?? 0);
}

/** What-if projection for the sliders: monthly views at the chosen rhythm, and the change vs today. */
export function projectReach(m: AccountMetrics, o: { postsPerWeek: number; repliesPerDay: number }): { monthlyViews: number; deltaVsToday: number } {
  const monthlyViews = monthlyReach(o.postsPerWeek, o.repliesPerDay, m);
  return { monthlyViews, deltaVsToday: monthlyViews - monthlyReach(m.postsPerWeek, m.repliesPerDay ?? 0, m) };
}
