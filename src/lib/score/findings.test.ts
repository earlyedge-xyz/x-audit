import { describe, expect, it } from "vitest";
import type { AccountMetrics } from "@/lib/metrics/types";
import { computeFindings, peerQuartiles } from "./findings";

const m = (o: Partial<AccountMetrics> = {}): AccountMetrics => ({
  posts30d: 20, postsPerWeek: 4.7, medianViews: 5000, p25Views: 3000, p75Views: 8000, bestPostId: null, worstPostId: null,
  medianLikes: 50, engagementPerView: 0.012, replies30d: 90, repliesPerDay: 3, medianReplyViews: 400, repostShare: 0.1,
  spikeShare: 0.3, formats: [{ format: "text", posts: 20, medianViews: 5000 }], replyMix: { external: 60, underOwnPosts: 20, ownThreads: 10 },
  postsCapped: false, ...o,
});
const base = { followers: 200_000, repliesFetched: true, affiliates: { checked: true, list: [{ handle: "f", displayName: null, avatarUrl: null, followers: 1, posts30d: 3, amplifications: 2, source: "bio" as const }], xAffiliatesCount: null }, quartiles: null, peersLabel: "Solana DEX projects" };
const types = (f: ReturnType<typeof computeFindings>) => f.map((x) => x.type);

describe("computeFindings", () => {
  it("finds nothing on a healthy account", () => {
    expect(computeFindings({ ...base, metrics: m(), followers: 100_000 })).toEqual([]);
  });

  it("flags repost bloat, spike dependency and low reach with the numbers behind them", () => {
    const f = computeFindings({ ...base, metrics: m({ repostShare: 0.5, reposts30d: 20, spikeShare: 0.7, medianViews: 800 }) });
    expect(types(f)).toEqual(["repostBloat", "spikeDependency", "lowReachRate"]);
    expect(f[0].evidence).toContain("50% of your feed");
    expect(f[0].evidence).toContain("20 reposts vs 20 original posts");
    expect(f[1].evidence).toContain("70%");
    expect(f.every((x) => x.fix.length > 10)).toBe(true);
  });

  it("measures reach against peers when there are enough", () => {
    const peers = [0.01, 0.02, 0.03, 0.04].map((r, i) => ({ handle: `p${i}`, displayName: null, curated: true, followers: 100_000, metrics: m({ medianViews: r * 100_000 }) }));
    const q = peerQuartiles(peers)!;
    const f = computeFindings({ ...base, metrics: m({ medianViews: 2000 }), followers: 200_000, quartiles: q });
    expect(f.find((x) => x.type === "lowReachRate")!.evidence).toMatch(/Solana DEX projects median is 2\.5%/);
  });

  it("flags weak reply discovery and an underused winning format", () => {
    const f = computeFindings({
      ...base,
      metrics: m({
        repliesPerDay: 2, replyMix: { external: 5, underOwnPosts: 40, ownThreads: 15 },
        formats: [{ format: "text", posts: 18, medianViews: 4000 }, { format: "thread", posts: 2, medianViews: 15000 }], medianViews: 4500,
      }),
      followers: 100_000,
    });
    expect(types(f)).toEqual(["weakReplyDiscovery", "underusedFormat"]);
    expect(f[1].title).toBe("Your thread posts win, but you rarely post them");
  });

  it("calls out missing affiliate amplification as a low-severity lever", () => {
    const f = computeFindings({ ...base, metrics: m(), followers: 100_000, affiliates: { checked: true, list: [], xAffiliatesCount: null } });
    expect(f).toEqual([expect.objectContaining({ type: "noAffiliateAmplification", title: "No active affiliate/founder amplification detected", severity: "low" })]);
  });

  it("never claims the median is below the account's own top quarter", () => {
    const f = computeFindings({ ...base, metrics: m({ medianViews: 1000, p75Views: 9000 }), followers: 50_000 });
    expect(JSON.stringify(f)).not.toMatch(/top quarter of posts|best quarter/);
  });
});
