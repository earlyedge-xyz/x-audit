import { calibration } from "@/lib/intelligence";
import type { AccountMetrics } from "@/lib/metrics/types";
import { PILLARS, type AccountScore, type AffiliateCheck, type PillarKey, type PillarScore, type ScorePart, type Tier } from "./rubric";

export type { AccountScore, Affiliate, AffiliateCheck, PillarScore, Tier } from "./rubric";

/** Every cutoff and weight comes from data/audit-intelligence/calibration.json. */
const { measures, thresholds, pillarWeights, tiers } = calibration;

export const tierFor = (score: number): Tier => (tiers.find((t) => score >= t.min) ?? tiers[tiers.length - 1]).label;

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
type MeasureKey = keyof typeof measures;
/** 0 at the measure's `zero`, 1 at its `full`. */
const linear = (key: MeasureKey, v: number) => clamp01((v - measures[key].zero) / (measures[key].full - measures[key].zero));
/** Same on a log scale (for rates that span orders of magnitude). */
const logScale = (key: MeasureKey, v: number) => (v <= 0 ? 0 : clamp01(Math.log(v / measures[key].zero) / Math.log(measures[key].full / measures[key].zero)));
const round1 = (n: number) => Math.round(n * 10) / 10;
const pct = (x: number) => `${(x * 100).toFixed(x < 0.1 ? 1 : 0)}%`;
/** A part before its points are scaled to the pillar's weight. */
type RawPart = { label: string; value: string; fraction: number; points: number };
const part = (key: MeasureKey, label: string, value: string, fraction: number): RawPart => ({ label, value, fraction, points: measures[key].points });

type Input = {
  profile: { followers: number | null };
  metrics: AccountMetrics;
  repliesFetched: boolean;
};

function reach({ profile, metrics: m }: Input): PillarScore {
  const notes: string[] = [];
  const rate = m.medianViews != null && profile.followers ? m.medianViews / profile.followers : null;
  if (rate == null) notes.push("Follower count or views missing: reach rate scored 0.");
  const spike = m.spikeShare ?? null;
  if (spike == null) notes.push("Fewer than 4 posts with views: spike dependency scored at the midpoint.");
  const parts = [
    part("reachRate", "Median views ÷ followers", rate == null ? "n/a" : pct(rate), rate == null ? 0 : logScale("reachRate", rate)),
    part("spikeShare", "Views from top 2 posts", spike == null ? "n/a" : pct(spike), spike == null ? 0.5 : linear("spikeShare", spike)),
  ];
  return pillar("reach", parts, notes);
}

function engagement({ metrics: m }: Input): PillarScore {
  const er = m.medianEngagementRate ?? m.engagementPerView;
  const conv = m.repliesPer1kViews ?? null;
  const parts = [
    part("engagementRate", "Median engagement rate", er == null ? "n/a" : pct(er), er == null ? 0 : logScale("engagementRate", er)),
    part("repliesPer1kViews", "Replies per 1K views", conv == null ? "n/a" : conv.toFixed(2), conv == null ? 0 : logScale("repliesPer1kViews", conv)),
  ];
  return pillar("engagement", parts, []);
}

/** Views-weighted use of formats: 1 when every post is in the best-performing format. */
type ScoredFormat = NonNullable<AccountMetrics["formats"]>[number] & { medianViews: number };

export function formatRoi(formats: NonNullable<AccountMetrics["formats"]>): { ratio: number; best: ScoredFormat } | null {
  // A format seen once or twice is luck, not a pattern.
  const scored = formats.filter((f): f is ScoredFormat => f.posts >= thresholds.minFormatPosts && f.medianViews != null);
  if (scored.length < 2) return null;
  const best = scored.reduce((a, b) => (b.medianViews > a.medianViews ? b : a));
  if (best.medianViews <= 0) return null;
  const total = scored.reduce((s, f) => s + f.posts, 0);
  const weighted = scored.reduce((s, f) => s + f.posts * f.medianViews, 0) / total;
  return { ratio: weighted / best.medianViews, best };
}

function content({ metrics: m }: Input): PillarScore {
  const notes: string[] = [];
  const rs = m.repostShare;
  const roi = m.formats ? formatRoi(m.formats) : null;
  if (!roi) notes.push(`Fewer than 2 formats with ${thresholds.minFormatPosts}+ posts: format ROI scored at the midpoint.`);
  const parts = [
    part("repostShare", "Original posts (vs reposts)", rs == null ? "n/a" : pct(1 - rs), rs == null ? 0.5 : linear("repostShare", rs)),
    part("hookPassRate", "Posts with a strong hook", m.hookPassRate == null ? "n/a" : pct(m.hookPassRate), m.hookPassRate == null ? 0 : linear("hookPassRate", m.hookPassRate)),
    part("formatRoi", "Format ROI", roi ? pct(roi.ratio) : "n/a", roi ? linear("formatRoi", roi.ratio) : 0.5),
  ];
  return pillar("content", parts, notes);
}

function replyGame({ metrics: m, repliesFetched }: Input): PillarScore {
  if (!repliesFetched || m.repliesPerDay == null) {
    const f = thresholds.unknownRepliesFraction;
    return pillar(
      "replies",
      [part("repliesPerDay", "Replies per day", "unknown", f), part("replyReach", "Reply reach", "unknown", f), part("externalReplyShare", "Replies to other accounts", "unknown", f)],
      [`Replies couldn't be read, so this pillar is scored conservatively (${pct(f)}).`],
    );
  }
  const mix = m.replyMix;
  const total = mix ? mix.external + mix.underOwnPosts + mix.ownThreads : 0;
  const discovery = mix && total ? mix.external / total : null;
  const replyReach = m.medianReplyViews != null && m.medianViews ? m.medianReplyViews / m.medianViews : null;
  const parts = [
    // Square root: the first few replies a day count most.
    part("repliesPerDay", "Replies per day", m.repliesPerDay.toFixed(1), Math.sqrt(linear("repliesPerDay", m.repliesPerDay))),
    part("replyReach", "Median views per reply", replyReach == null ? "n/a" : `${pct(replyReach)} of a post`, replyReach == null ? 0 : logScale("replyReach", replyReach)),
    part("externalReplyShare", "Replies to other accounts", discovery == null ? "n/a" : pct(discovery), discovery == null ? 0 : linear("externalReplyShare", discovery)),
  ];
  return pillar("replies", parts, []);
}

function affiliates(input: Input, a: AffiliateCheck | null): PillarScore {
  if (!a || !a.checked) {
    return pillar("affiliates", [{ label: "Affiliates checked", value: "no", fraction: thresholds.noAffiliatesFraction, points: 1 }], ["We couldn't check affiliated accounts, so this pillar is scored conservatively."]);
  }
  if (!a.list.length) {
    return pillar(
      "affiliates",
      [{ label: "Affiliated accounts found", value: "0", fraction: thresholds.noAffiliatesFraction, points: 1 }],
      ["No active affiliate/founder amplification detected: no affiliate label and no @handles in the bio."],
    );
  }
  const active = a.list.filter((x) => (x.posts30d ?? 0) > 0).length;
  const amplifiers = a.list.filter((x) => (x.amplifications ?? 0) > 0).length;
  const followers = a.list.reduce((s, x) => s + (x.followers ?? 0), 0);
  const ratio = input.profile.followers ? followers / input.profile.followers : 0;
  const notes = amplifiers ? [] : ["Affiliates found, but none reposted or quoted you in 30 days."];
  return pillar(
    "affiliates",
    [
      part("activeAffiliates", "Active affiliated accounts", `${active} of ${a.list.length}`, linear("activeAffiliates", active)),
      part("amplifyingAffiliates", "Affiliates amplifying you", String(amplifiers), linear("amplifyingAffiliates", amplifiers)),
      part("affiliateAudience", "Affiliate audience vs yours", pct(ratio), linear("affiliateAudience", ratio)),
    ],
    notes,
  );
}

/** Scales the parts so they add up to the pillar's weight. */
function pillar(key: PillarKey, raw: RawPart[], notes: string[]): PillarScore {
  const def = PILLARS.find((p) => p.key === key)!;
  const weight = pillarWeights[key];
  const total = raw.reduce((s, p) => s + p.points, 0);
  const parts: ScorePart[] = raw.map((p) => {
    const max = (p.points / total) * weight;
    return { label: p.label, value: p.value, points: round1(p.fraction * max), max: round1(max) };
  });
  const score = Math.min(weight, round1(parts.reduce((s, p) => s + p.points, 0)));
  return { key, label: def.label, score, max: weight, parts, notes };
}

/** 0–100 from measured data only. */
export function scoreAccount(input: Input, a: AffiliateCheck | null): AccountScore {
  const pillars = [reach(input), engagement(input), content(input), replyGame(input), affiliates(input, a)];
  const total = Math.round(pillars.reduce((s, p) => s + p.score, 0));
  return { total, tier: tierFor(total), pillars };
}
