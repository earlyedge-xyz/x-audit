import { calibration } from "@/lib/intelligence";
import { median, percentile } from "@/lib/metrics/account";
import { MIN_BENCHMARK_PEERS, type PeerMetrics } from "@/lib/metrics/benchmark";
import type { AccountMetrics } from "@/lib/metrics/types";
import { formatRoi } from "./pillars";
import { FORMAT_LABEL, type AccountScore, type AffiliateCheck } from "./rubric";

const { findings: limits, measures, thresholds } = calibration;

export type Severity = "high" | "medium" | "low";
export type FindingType = "repostBloat" | "spikeDependency" | "lowReachRate" | "weakReplyDiscovery" | "underusedFormat" | "noAffiliateAmplification";
export interface Finding {
  type: FindingType;
  title: string;
  /** The measured numbers behind it. */
  evidence: string;
  severity: Severity;
  fix: string;
}

type Band = { median: number; p75: number } | null;
export interface PeerQuartiles {
  count: number;
  medianViews: Band;
  viewsPerFollower: Band;
  postsPerWeek: Band;
  repliesPerDay: Band;
  engagementPerView: Band;
  medianLikes: Band;
}

const band = (values: (number | null | undefined)[]): Band => {
  const v = values.filter((x): x is number => typeof x === "number" && Number.isFinite(x));
  return v.length >= MIN_BENCHMARK_PEERS ? { median: median(v)!, p75: percentile(v, 0.75)! } : null;
};

/** Median and top quarter of curated peers on each headline metric (null with too few). */
export function peerQuartiles(peers: PeerMetrics[]): PeerQuartiles | null {
  const usable = peers.filter((p) => p.curated && p.metrics.posts30d > 0 && p.metrics.medianViews != null);
  if (usable.length < MIN_BENCHMARK_PEERS) return null;
  return {
    count: usable.length,
    medianViews: band(usable.map((p) => p.metrics.medianViews)),
    viewsPerFollower: band(usable.map((p) => (p.followers ? p.metrics.medianViews! / p.followers : null))),
    postsPerWeek: band(usable.map((p) => p.metrics.postsPerWeek)),
    repliesPerDay: band(usable.map((p) => p.metrics.repliesPerDay)),
    engagementPerView: band(usable.map((p) => p.metrics.engagementPerView)),
    medianLikes: band(usable.map((p) => p.metrics.medianLikes)),
  };
}

const pct = (x: number) => `${(x * 100).toFixed(x < 0.1 ? 1 : 0)}%`;
const num = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(n >= 10_000 ? 0 : 1).replace(/\.0$/, "")}K` : String(Math.round(n)));
const ORDER: Record<Severity, number> = { high: 0, medium: 1, low: 2 };

/**
 * The account's real failure modes, from measured numbers only. Each has the evidence and one fix.
 * `peersLabel` names the peer group, e.g. "Solana DEX projects".
 */
export function computeFindings(o: {
  metrics: AccountMetrics;
  followers: number | null;
  repliesFetched: boolean;
  affiliates: AffiliateCheck | null;
  quartiles: PeerQuartiles | null;
  peersLabel: string;
  /** The cohort's median reach rate (cohorts.json), used when too few peers are measured. */
  baselineReachRate?: number | null;
}): Finding[] {
  const m = o.metrics;
  const q = o.quartiles;
  const out: Finding[] = [];

  const rs = m.repostShare;
  if (rs != null && rs > limits.repostShare.medium) {
    const reposts = m.reposts30d ?? Math.round((rs / (1 - rs)) * m.posts30d);
    out.push({
      type: "repostBloat",
      title: "Reposts are crowding out your own posts",
      evidence: `${pct(rs)} of your feed in the last 30 days was reposts (${reposts} reposts vs ${m.posts30d} original posts). Reposts earn you no views of your own.`,
      severity: rs > limits.repostShare.high ? "high" : "medium",
      fix: "Swap most reposts for quote posts that add one line of your own take, or for original posts on the same news.",
    });
  }

  const spike = m.spikeShare;
  if (spike != null && spike > limits.spikeShare.medium) {
    out.push({
      type: "spikeDependency",
      title: "Your month rides on two posts",
      evidence: `Your top 2 posts brought in ${pct(spike)} of your 30-day views, while your typical post got ${m.medianViews == null ? "n/a" : num(m.medianViews)} views. Routine posts aren't pulling their weight.`,
      severity: spike > limits.spikeShare.high ? "high" : "medium",
      fix: "Find what the two spikes had in common (format, topic, hook) and turn it into a weekly series instead of a one-off.",
    });
  }

  const rate = m.medianViews != null && o.followers ? m.medianViews / o.followers : null;
  if (rate != null) {
    const ref = q?.viewsPerFollower;
    const norm = o.baselineReachRate ?? null;
    // Best reference first: measured peers, the cohort's baseline, then a general cutoff.
    const cut = ref ? { medium: ref.median, high: ref.median / 2 } : norm ? { medium: norm, high: norm / 2 } : limits.reachRate;
    const low = rate < cut.medium;
    if (low) {
      out.push({
        type: "lowReachRate",
        title: "Most of your followers never see your posts",
        evidence: ref
          ? `Your median post reaches ${pct(rate)} of your followers. The ${o.peersLabel} median is ${pct(ref.median)} and the top quarter ${pct(ref.p75)}.`
          : `Your median post reaches ${pct(rate)} of your ${num(o.followers!)} followers (${norm ? `similar projects typically reach ${pct(norm)}` : `healthy accounts reach ${pct(limits.reachRate.medium)} to ${pct(measures.reachRate.full)}`}).`,
        severity: rate < cut.high ? "high" : "medium",
        fix: "Post less filler and more posts people react to in the first hour: a clear number or claim in line one, one idea per post.",
      });
    }
  }

  if (o.repliesFetched && m.repliesPerDay != null) {
    const mix = m.replyMix;
    const total = mix ? mix.external + mix.underOwnPosts + mix.ownThreads : 0;
    const external = mix && total ? mix.external / total : 0;
    const peerTop = q?.repliesPerDay?.p75 ?? null;
    const few = m.repliesPerDay < Math.max(limits.repliesPerDay.medium, (peerTop ?? 0) / 2);
    if (few || external < limits.externalReplyShare.medium) {
      out.push({
        type: "weakReplyDiscovery",
        title: few ? "You barely reply, so new people never find you" : "Your replies stay inside your own posts",
        evidence: `${m.repliesPerDay.toFixed(1)} replies a day${peerTop != null ? ` (peer top quarter: ${peerTop.toFixed(1)})` : ""}; ${total ? pct(external) : "none"} went to other accounts' conversations, where new followers come from.`,
        severity: m.repliesPerDay < limits.repliesPerDay.high || (total > 5 && external < limits.externalReplyShare.high) ? "high" : "medium",
        fix: "Spend 15 minutes a day replying under bigger accounts in your niche with a specific data point, not a GM or emoji.",
      });
    }
  }

  const roi = m.formats ? formatRoi(m.formats) : null;
  if (roi && m.medianViews) {
    const total = m.formats!.reduce((s, f) => s + f.posts, 0);
    const share = roi.best.posts / total;
    const lift = roi.best.medianViews / m.medianViews;
    if (lift >= limits.formatLift.medium && share < thresholds.underusedFormatShare) {
      out.push({
        type: "underusedFormat",
        title: `Your ${FORMAT_LABEL[roi.best.format]} posts win, but you rarely post them`,
        evidence: `${FORMAT_LABEL[roi.best.format]} posts get a median of ${num(roi.best.medianViews)} views (${lift.toFixed(1)}× your typical post) but are only ${pct(share)} of what you post.`,
        severity: lift >= limits.formatLift.high ? "high" : "medium",
        fix: `Make at least a third of next month's posts ${FORMAT_LABEL[roi.best.format]} posts.`,
      });
    }
  }

  const a = o.affiliates;
  if (a?.checked) {
    const amplifiers = a.list.filter((x) => (x.amplifications ?? 0) > 0).length;
    if (!a.list.length || !amplifiers) {
      out.push({
        type: "noAffiliateAmplification",
        title: "No active affiliate/founder amplification detected",
        evidence: a.list.length
          ? `We found ${a.list.map((x) => `@${x.handle}`).join(", ")}, but none reposted or quoted you in the last 30 days.`
          : "No affiliate label on X and no founder or sub-brand @handles in your bio.",
        severity: "low",
        fix: "Put your founder's and sub-brands' @handles in your bio, and have them quote your launches with their own take within the first hour.",
      });
    }
  }

  return out.sort((x, y) => ORDER[x.severity] - ORDER[y.severity]);
}

/** Convenience: findings plus a short headline for both scored accounts. */
export type ScoredAccounts = { target: AccountScore; competitor: AccountScore };
