import { AccountNotFoundError } from "@/lib/apify/client";
import { computeAccountMetrics } from "@/lib/metrics/account";
import type { PeerMetrics } from "@/lib/metrics/benchmark";
import type { AccountData, ScrapedPost } from "@/lib/metrics/types";
import { topicsGapSize, postIndex } from "./analyse";
import { computeFundamentals } from "@/lib/defillama/fundamentals";
import { assembleMeasured, toAccountSection } from "./measure";
import type { AnalysisSection, MeasuredSection } from "./schema";

/** Sample-mode data (MOCK_AUDIT=true): deterministic, clearly labelled as a sample in the UI. */

const MOCK_UNAVAILABLE: Record<string, "private" | "suspended" | "not_found"> = {
  private_test: "private",
  suspended_test: "suspended",
  notfound_test: "not_found",
};

function seed(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

const TEXTS = [
  "Excited to announce our new partnership! 🚀",
  "GM builders ☀️",
  "Deposits just crossed a new all-time high. Here's what drove it 🧵",
  "Weekly update: vaults, rates and what's next",
  "How our risk engine kept users safe during last week's volatility",
  "Join our community call tomorrow",
  "Real yield, real numbers: this month's revenue breakdown",
  "New integration is live",
  "Thread: 5 ways to use leverage without getting liquidated",
  "We're hiring!",
];

function mockAccount(handle: string, base: number, perWeek: number, now: Date): AccountData {
  const s = seed(handle.toLowerCase());
  const count = Math.round((perWeek / 7) * 30);
  const posts: ScrapedPost[] = Array.from({ length: count }, (_, i) => {
    const id = `18${String(s).padStart(10, "0").slice(0, 10)}${String(i).padStart(3, "0")}`;
    const factor = 0.3 + (((s >> (i % 16)) + i * 37) % 100) / 40;
    const views = Math.round(base * factor);
    return {
      id,
      url: `https://x.com/${handle}/status/${id}`,
      text: TEXTS[(i + s) % TEXTS.length],
      createdAt: new Date(now.getTime() - ((i + 0.5) * 30 * 86_400_000) / Math.max(count, 1)).toISOString(),
      kind: "post",
      views,
      likes: Math.round(views / 80),
      replies: Math.round(views / 900),
      reposts: Math.round(views / 400),
      quotes: Math.round(views / 3000),
      bookmarks: Math.round(views / 1500),
    };
  });
  const replies: ScrapedPost[] = Array.from({ length: Math.round(perWeek * 2) }, (_, i) => ({
    ...posts[0],
    id: `19${String(s).padStart(10, "0").slice(0, 10)}${String(i).padStart(3, "0")}`,
    kind: "reply",
    text: "Thanks for the feedback!",
    views: Math.round(base / 12),
    createdAt: new Date(now.getTime() - (i + 1) * 86_400_000).toISOString(),
  }));
  return {
    profile: { handle, displayName: handle.replace(/_/g, " "), bio: "Sample bio: placeholder text for sample mode.", followers: 10_000 + (s % 200_000), avatarUrl: null },
    posts,
    replies,
    repostCount: Math.round(count * 0.3),
    fetchedAt: now.toISOString(),
    repliesFetched: true,
  };
}

const MOCK_PEERS = ["peer_alpha", "peer_beta", "peer_gamma", "peer_delta", "peer_epsilon", "peer_zeta", "peer_eta", "peer_theta", "peer_iota"];

export function mockMeasure(target: string, competitor: string, now = new Date()): MeasuredSection {
  for (const h of [target, competitor]) {
    const reason = MOCK_UNAVAILABLE[h.toLowerCase()];
    if (reason) throw new AccountNotFoundError(h, reason);
  }
  const t = mockAccount(target, 2500, 5, now);
  const c = mockAccount(competitor, 9000, 12, now);
  const peerData = MOCK_PEERS.map((h, i) => mockAccount(h, 1500 + i * 1800, 3 + i, now));
  const peers: PeerMetrics[] = peerData.map((d) => ({ handle: d.profile.handle, displayName: d.profile.displayName, curated: true, metrics: computeAccountMetrics(d, now) }));
  const peerPosts = peerData
    .flatMap((d) => [...d.posts].sort((a, b) => b.views! - a.views!).slice(0, 2).map((p) => ({ ...p, handle: d.profile.handle })))
    .sort((a, b) => b.views! - a.views!)
    .slice(0, 10);
  const measured = assembleMeasured({
    target: toAccountSection(t, now),
    competitor: toAccountSection(c, now),
    classification: { chain: "solana", category: "lending-credit", source: "tracked" },
    scope: "chain+category",
    peers,
    suggested: [],
    peerPosts,
  });
  // Made-up TVLs (sample mode never calls DefiLlama): the target is big on-chain but quiet on X.
  const sampleProject = (handle: string, tvl: number) => ({
    id: `sample-${handle}`, parentId: null, name: `Sample ${handle}`, slug: `sample-${handle}`, twitter: null, url: null, llamaCategory: "Lending", category: "lending-credit" as const, chain: "solana" as const, tvl,
  });
  measured.fundamentals = computeFundamentals(
    { handle: measured.target.profile.handle, medianViews: measured.target.metrics.medianViews, project: sampleProject(target, 900e6), matchedBy: "peer-list" },
    measured.peers.list.map((p, i) => ({ handle: p.handle, medianViews: p.medianViews, project: sampleProject(p.handle, [40e6, 120e6, 60e6, 300e6, 20e6, 1.2e9, 75e6, 15e6, 250e6][i % 9]) })),
    now,
  );
  return measured;
}

export function mockAnalyse(m: MeasuredSection) {
  const tp = m.target.posts;
  const cp = m.competitor.posts;
  const weakest = [...tp].sort((a, b) => (a.views ?? 0) - (b.views ?? 0)).slice(0, 3);
  const best = (posts: typeof cp) => [...posts].sort((a, b) => (b.views ?? 0) - (a.views ?? 0))[0];
  const analysis: AnalysisSection = {
    summary: `Sample: @${m.competitor.profile.handle} turns numbers into stories; @${m.target.profile.handle} leads with announcements.`,
    categories: [
      { key: "positioning", score: 62, verdict: "Sample verdict: the bio names no product or user." },
      { key: "hooks", score: 55, verdict: "Sample verdict: first lines open with 'Excited to announce'." },
      { key: "narrativeGap", score: 48, verdict: "Sample verdict: the competitor owns the revenue narrative." },
      { key: "cadence", score: 58, verdict: "Sample verdict: posting is bursty with few replies." },
    ],
    gaps: [
      { type: "hooks", title: "Announcements bury the news", explanation: "Sample: your lowest-view posts open with hype words, not the outcome.", fix: "Lead with the number or the user benefit.", postIds: weakest.map((p) => p.id) },
      { type: "cadence", title: "Too few posts to compete", explanation: "Sample: peers post more than twice as often.", fix: "Commit to one data post per weekday.", postIds: tp.slice(0, 2).map((p) => p.id) },
      { type: "topics", title: "You never talk revenue", explanation: "Sample: the competitor's best posts are monthly revenue breakdowns.", fix: "Publish a monthly numbers thread.", postIds: cp.slice(0, 2).map((p) => p.id) },
      { type: "observation", title: "No pinned explainer", explanation: "Sample: there is no evergreen post explaining the product.", fix: "Pin a 5-post explainer thread.", postIds: [] },
    ],
    rewrites: weakest.map((p) => ({ postId: p.id, rewrite: "Deposits up 40% this month. Here's the one change that did it 🧵", why: "Sample: leads with a concrete result.", beatenByPostId: best(cp)?.id ?? null })),
    topics: [
      { topic: "Product updates", targetPostIds: tp.slice(0, 3).map((p) => p.id), competitorPostIds: cp.slice(0, 2).map((p) => p.id), peerPostIds: [] },
      { topic: "Revenue & numbers", targetPostIds: [], competitorPostIds: cp.slice(2, 5).map((p) => p.id), peerPostIds: m.peerPosts.slice(0, 2).map((p) => p.id) },
      { topic: "Risk & safety", targetPostIds: tp.slice(3, 4).map((p) => p.id), competitorPostIds: [], peerPostIds: m.peerPosts.slice(2, 3).map((p) => p.id) },
    ],
    quickWins: [
      { title: "Rewrite your next 5 hooks", detail: "Sample: open with the number, not the announcement.", timing: "Days 1-3" },
      { title: "Start a weekly numbers post", detail: "Sample: deposits, revenue and users every Monday.", timing: "Days 4-7" },
      { title: "Reply to 10 ecosystem accounts a day", detail: "Sample: be in the conversation where your users are.", timing: "Days 1-14" },
    ],
  };
  const idx = postIndex(m);
  return { analysis, topicsGap: topicsGapSize(analysis.topics, idx.views, idx.targetMonthlyViews) };
}
