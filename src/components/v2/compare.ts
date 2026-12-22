import { formatViews } from "./copy";

type Metrics = {
  postsPerWeek: number;
  medianViews: number | null;
  medianLikes: number | null;
  engagementPerView: number | null;
  repliesPerDay: number | null;
  bestPostId: string | null;
};
export type CompareSide = {
  profile: { handle: string; followers: number | null };
  metrics: Metrics;
  posts: { id: string; views: number | null }[];
};

export interface Comparison {
  key: string;
  label: string;
  you: string;
  them: string;
  /** Raw values, for drawing bars. */
  youValue: number;
  themValue: number;
  leader: "you" | "them" | "level";
  headline: string;
}

type Family = "reach" | "rhythm" | "replies" | "engagement" | "audience";

interface Metric {
  key: string;
  family: Family;
  label: string;
  get: (s: CompareSide) => number | null;
  fmt: (n: number) => string;
  /** Sentence when one side leads by `x` (e.g. "3.6"). */
  lead: (leader: "you" | "them", x: string, other: string) => string;
  /** Sentence when the trailing side is at zero (optional). */
  zero?: (leader: "you" | "them", v: string, other: string) => string;
  /** Noun used for "Level with @x on …". */
  noun: string;
}

const dec = (n: number) => (n === 0 ? "0" : n.toFixed(1));
const pct = (n: number) => `${(n * 100).toFixed(1)}%`;
const best = (s: CompareSide) => s.posts.find((p) => p.id === s.metrics.bestPostId)?.views ?? null;

const METRICS: Metric[] = [
  {
    key: "medianViews", family: "reach", label: "Median views per post", noun: "views per post",
    get: (s) => s.metrics.medianViews, fmt: formatViews,
    lead: (l, x, o) => (l === "them" ? `${o} gets ${x}× your views per post` : `You get ${x}× ${o}'s views per post`),
  },
  {
    key: "viewsPerFollower", family: "reach", label: "Views per follower", noun: "reach per follower",
    get: (s) => (s.metrics.medianViews != null && s.profile.followers ? s.metrics.medianViews / s.profile.followers : null), fmt: pct,
    lead: (l, x, o) => (l === "them" ? `${o} reaches ${x}× more of their followers per post` : `You reach ${x}× more of your followers per post than ${o}`),
  },
  {
    key: "bestPost", family: "reach", label: "Views on best post", noun: "best-post views",
    get: best, fmt: formatViews,
    lead: (l, x, o) => (l === "them" ? `${o}'s best post got ${x}× the views of yours` : `Your best post got ${x}× the views of ${o}'s`),
  },
  {
    key: "postsPerWeek", family: "rhythm", label: "Posts per week", noun: "posting rhythm",
    get: (s) => s.metrics.postsPerWeek, fmt: dec,
    lead: (l, x, o) => (l === "them" ? `${o} posts ${x}× as often as you` : `You post ${x}× as often as ${o}`),
    zero: (l, v, o) => (l === "them" ? `${o} posts ${v} times a week; you haven't posted` : `You post ${v} times a week; ${o} hasn't posted`),
  },
  {
    key: "repliesPerDay", family: "replies", label: "Replies per day", noun: "replies",
    get: (s) => s.metrics.repliesPerDay, fmt: dec,
    lead: (l, x, o) => (l === "them" ? `${o} replies ${x}× as often as you` : `You reply ${x}× as often as ${o}`),
    zero: (l, v, o) => (l === "them" ? `${o} replies ${v} times a day; you don't reply` : `You reply ${v} times a day; ${o} doesn't`),
  },
  {
    key: "engagementPerView", family: "engagement", label: "Engagement per view", noun: "engagement per view",
    get: (s) => s.metrics.engagementPerView, fmt: pct,
    lead: (l, x, o) => (l === "them" ? `${o}'s posts get ${x}× your engagement per view` : `Your posts get ${x}× ${o}'s engagement per view`),
  },
  {
    key: "medianLikes", family: "engagement", label: "Median likes per post", noun: "likes per post",
    get: (s) => s.metrics.medianLikes, fmt: formatViews,
    lead: (l, x, o) => (l === "them" ? `${o} gets ${x}× your likes per post` : `You get ${x}× ${o}'s likes per post`),
  },
  {
    key: "followers", family: "audience", label: "Followers", noun: "followers",
    get: (s) => s.profile.followers, fmt: formatViews,
    lead: (l, x, o) => (l === "them" ? `${o} has ${x}× your followers` : `You have ${x}× ${o}'s followers`),
  },
];

const LEVEL = 1.15;
const ZERO_SCORE = Math.log(10);
const times = (r: number) => (r >= 10 ? String(Math.round(r)) : r.toFixed(1).replace(/\.0$/, ""));

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * The `n` most different numbers between you and the other side, at most one per family, biggest
 * difference first. `otherLabel` names the other side (default its @handle; e.g. "the peer top quarter").
 */
export function pickComparisons(you: CompareSide, them: CompareSide, n = 3, otherLabel?: string, skip: readonly string[] = []): Comparison[] {
  const other = otherLabel ?? `@${them.profile.handle}`;
  const scored = METRICS.filter((m) => !skip.includes(m.key)).flatMap((m) => {
    const a = m.get(you);
    const b = m.get(them);
    if (a == null || b == null || !Number.isFinite(a) || !Number.isFinite(b) || (a <= 0 && b <= 0)) return [];
    const hi = Math.max(a, b);
    const lo = Math.min(a, b);
    const ratio = lo > 0 ? hi / lo : Infinity;
    const leader: Comparison["leader"] = ratio < LEVEL ? "level" : a > b ? "you" : "them";
    const score = lo > 0 ? Math.log(ratio) : ZERO_SCORE;
    let headline: string;
    if (leader === "level") headline = `Level with ${other} on ${m.noun}`;
    else if (lo === 0) headline = m.zero ? m.zero(leader, m.fmt(hi), other) : leader === "them" ? `${other}: ${m.fmt(hi)}, you: 0` : `You: ${m.fmt(hi)}, ${other}: 0`;
    else headline = m.lead(leader, times(ratio), other);
    return [{ m, score, c: { key: m.key, label: m.label, you: m.fmt(a), them: m.fmt(b), youValue: a, themValue: b, leader, headline: capital(headline) } }];
  });
  // Stable sort keeps list order for ties (most familiar numbers first).
  scored.sort((x, y) => y.score - x.score);
  const used = new Set<Family>();
  const out: Comparison[] = [];
  for (const s of scored) {
    if (used.has(s.m.family)) continue;
    used.add(s.m.family);
    out.push(s.c);
    if (out.length === n) break;
  }
  return out;
}

/** Fewer posts than this in 30 days and the competitor is too quiet to benchmark against. */
export const QUIET_COMPETITOR_POSTS = 5;

type Quartiles = { medianViews: Band; viewsPerFollower: Band; postsPerWeek: Band; repliesPerDay: Band; engagementPerView: Band; medianLikes: Band } | null;
type Band = { median: number; p75: number } | null;

/** A stand-in side built from the peer top quarter (75th percentile) of each metric. */
export function peerTopQuarterSide(q: NonNullable<Quartiles>): CompareSide {
  return {
    profile: { handle: "peers", followers: null },
    metrics: {
      postsPerWeek: q.postsPerWeek?.p75 ?? 0,
      medianViews: q.medianViews?.p75 ?? null,
      medianLikes: q.medianLikes?.p75 ?? null,
      engagementPerView: q.engagementPerView?.p75 ?? null,
      repliesPerDay: q.repliesPerDay?.p75 ?? null,
      bestPostId: null,
    },
    posts: [],
  };
}

/** Views per follower for the peer side comes straight from the quartiles (it has no follower count). */
export function compareAgainstPeers(you: CompareSide, q: NonNullable<Quartiles>, label: string, n = 3): Comparison[] {
  const side = peerTopQuarterSide(q);
  const vpf = q.viewsPerFollower?.p75;
  // Give the stand-in a notional follower count that reproduces the peer top-quarter reach rate.
  if (vpf && side.metrics.medianViews) side.profile.followers = side.metrics.medianViews / vpf;
  // Followers and best post have no peer-quartile equivalent: the stand-in side has neither.
  return pickComparisons(you, side, n, label, ["followers", "bestPost"]);
}
