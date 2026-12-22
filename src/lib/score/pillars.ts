import type { AccountMetrics } from "@/lib/metrics/types";

/** The 100-point rubric: 5 pillars of 20. Shared by the scorer, the report and the homepage. */
export const PILLARS = [
  { key: "reach", label: "Reach Efficiency", blurb: "Median views ÷ followers, and how much of your month rides on 2 posts" },
  { key: "engagement", label: "Engagement & Conviction", blurb: "Likes, replies and reposts per view, and conversation per 1K views" },
  { key: "content", label: "Content & Format Mix", blurb: "Original posts vs reposts, hook strength, and which formats earn views" },
  { key: "replies", label: "Reply Game", blurb: "Replies per day, views per reply, and replies that reach new people" },
  { key: "affiliates", label: "Affiliates & Ecosystem", blurb: "Founders, sub-brands and affiliates that amplify you" },
] as const;
export type PillarKey = (typeof PILLARS)[number]["key"];
export const PILLAR_MAX = 20;

export const TIERS = [
  { min: 90, label: "Elite" },
  { min: 75, label: "Strong" },
  { min: 60, label: "Competitive" },
  { min: 40, label: "Developing" },
  { min: 0, label: "Weak" },
] as const;
export type Tier = (typeof TIERS)[number]["label"];
export const tierFor = (score: number): Tier => TIERS.find((t) => score >= t.min)!.label;

export interface Affiliate {
  handle: string;
  displayName: string | null;
  avatarUrl: string | null;
  followers: number | null;
  /** Own posts in the last 30 days; null when we couldn't fetch the account. */
  posts30d: number | null;
  /** Reposts + quotes of the main account in the last 30 days. */
  amplifications: number | null;
  /** How we found it: X's affiliate label, or an @handle in the bio. */
  source: "x-affiliate" | "bio";
}
export interface AffiliateCheck {
  /** false when the lookup failed (then the score is conservative and says so). */
  checked: boolean;
  list: Affiliate[];
  /** Affiliated accounts X reports for a business account (X doesn't list them publicly). */
  xAffiliatesCount: number | null;
}

export interface ScorePart {
  label: string;
  /** Display value, e.g. "1.9%". */
  value: string;
  points: number;
  max: number;
}
export interface PillarScore {
  key: PillarKey;
  label: string;
  score: number;
  max: number;
  parts: ScorePart[];
  /** Plain notes, e.g. why a part was scored conservatively. */
  notes: string[];
}
export interface AccountScore {
  total: number;
  tier: Tier;
  pillars: PillarScore[];
}

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
/** 0 at `lo`, 1 at `hi`, on a log scale (for rates that span orders of magnitude). */
const logScale = (v: number, lo: number, hi: number) => (v <= 0 ? 0 : clamp01(Math.log(v / lo) / Math.log(hi / lo)));
const linear = (v: number, lo: number, hi: number) => clamp01((v - lo) / (hi - lo));
const round1 = (n: number) => Math.round(n * 10) / 10;
const pct = (x: number) => `${(x * 100).toFixed(x < 0.1 ? 1 : 0)}%`;
const part = (label: string, value: string, fraction: number, max: number): ScorePart => ({ label, value, points: round1(fraction * max), max });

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
    // 0.2% of followers per post scores 0; 5% scores full.
    part("Median views ÷ followers", rate == null ? "n/a" : pct(rate), rate == null ? 0 : logScale(rate, 0.002, 0.05), 14),
    // Top 2 posts ≤25% of monthly views is healthy; ≥65% means the month rides on two spikes.
    part("Views from top 2 posts", spike == null ? "n/a" : pct(spike), spike == null ? 0.5 : linear(0.65 - spike, 0, 0.4), 6),
  ];
  return pillar("reach", parts, notes);
}

function engagement({ metrics: m }: Input): PillarScore {
  const er = m.medianEngagementRate ?? m.engagementPerView;
  const conv = m.repliesPer1kViews ?? null;
  const parts = [
    // 0.2% → 0, 3% → full.
    part("Median engagement rate", er == null ? "n/a" : pct(er), er == null ? 0 : logScale(er, 0.002, 0.03), 12),
    // 0.05 replies per 1K views → 0, 2 → full.
    part("Replies per 1K views", conv == null ? "n/a" : conv.toFixed(2), conv == null ? 0 : logScale(conv, 0.05, 2), 8),
  ];
  return pillar("engagement", parts, []);
}

/** Views-weighted use of formats: 1 when every post is in the best-performing format. */
type ScoredFormat = NonNullable<AccountMetrics["formats"]>[number] & { medianViews: number };
export const MIN_FORMAT_POSTS = 3;

export function formatRoi(formats: NonNullable<AccountMetrics["formats"]>): { ratio: number; best: ScoredFormat } | null {
  // 3+ posts: a format seen twice is luck, not a pattern.
  const scored = formats.filter((f): f is ScoredFormat => f.posts >= MIN_FORMAT_POSTS && f.medianViews != null);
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
  if (!roi) notes.push("Fewer than 2 formats with 2+ posts: format ROI scored at the midpoint.");
  const parts = [
    // ≤10% reposts is full marks; 25% loses ~40%; ≥50% scores 0.
    part("Original posts (vs reposts)", rs == null ? "n/a" : pct(1 - rs), rs == null ? 0.5 : linear(0.5 - rs, 0, 0.4), 8),
    part("Posts with a strong hook", m.hookPassRate == null ? "n/a" : pct(m.hookPassRate), m.hookPassRate ?? 0, 6),
    part("Format ROI", roi ? pct(roi.ratio) : "n/a", roi ? roi.ratio : 0.5, 6),
  ];
  return pillar("content", parts, notes);
}

function replyGame({ metrics: m, repliesFetched }: Input): PillarScore {
  if (!repliesFetched || m.repliesPerDay == null) {
    return pillar(
      "replies",
      [part("Replies per day", "unknown", 0.25, 8), part("Reply reach", "unknown", 0.25, 6), part("Replies to other accounts", "unknown", 0.25, 6)],
      ["Replies couldn't be read, so this pillar is scored conservatively (25%)."],
    );
  }
  const mix = m.replyMix;
  const total = mix ? mix.external + mix.underOwnPosts + mix.ownThreads : 0;
  const discovery = mix && total ? mix.external / total : null;
  const replyReach = m.medianReplyViews != null && m.medianViews ? m.medianReplyViews / m.medianViews : null;
  const parts = [
    // 5 replies a day is full marks.
    part("Replies per day", m.repliesPerDay.toFixed(1), Math.sqrt(clamp01(m.repliesPerDay / 5)), 8),
    // A reply getting 1% of a typical post's views → 0; 25% → full.
    part("Median views per reply", replyReach == null ? "n/a" : `${pct(replyReach)} of a post`, replyReach == null ? 0 : logScale(replyReach, 0.01, 0.25), 6),
    // 60%+ of replies in other accounts' conversations is full marks.
    part("Replies to other accounts", discovery == null ? "n/a" : pct(discovery), discovery == null ? 0 : clamp01(discovery / 0.6), 6),
  ];
  return pillar("replies", parts, []);
}

function affiliates(input: Input, a: AffiliateCheck | null): PillarScore {
  if (!a || !a.checked) {
    return pillar("affiliates", [part("Affiliates checked", "no", 0.2, 20)], ["We couldn't check affiliated accounts, so this pillar is scored conservatively."]);
  }
  if (!a.list.length) {
    return pillar(
      "affiliates",
      [part("Affiliated accounts found", "0", 0.2, 20)],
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
      part("Active affiliated accounts", `${active} of ${a.list.length}`, Math.min(1, active / 2), 6),
      part("Affiliates amplifying you", String(amplifiers), Math.min(1, amplifiers / 2), 10),
      part("Affiliate audience vs yours", pct(ratio), clamp01(ratio / 0.5), 4),
    ],
    notes,
  );
}

function pillar(key: PillarKey, parts: ScorePart[], notes: string[]): PillarScore {
  const def = PILLARS.find((p) => p.key === key)!;
  const score = Math.min(PILLAR_MAX, round1(parts.reduce((s, p) => s + p.points, 0)));
  return { key, label: def.label, score, max: PILLAR_MAX, parts, notes };
}

/** 0–100 from measured data only. */
export function scoreAccount(input: Input, a: AffiliateCheck | null): AccountScore {
  const pillars = [reach(input), engagement(input), content(input), replyGame(input), affiliates(input, a)];
  const total = Math.round(pillars.reduce((s, p) => s + p.score, 0));
  return { total, tier: tierFor(total), pillars };
}
