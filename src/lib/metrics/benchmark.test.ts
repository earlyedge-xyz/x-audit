import { describe, expect, it } from "vitest";
import { computeBenchmark, computeLostReach, measuredGapSizes, peerRank, severityFor, type PeerMetrics } from "./benchmark";
import { projectReach } from "./projection";
import type { AccountMetrics } from "./types";

function m(over: Partial<AccountMetrics> = {}): AccountMetrics {
  return {
    posts30d: 29, postsPerWeek: 7, medianViews: 1000, p25Views: null, p75Views: null, bestPostId: null, worstPostId: null,
    medianLikes: null, engagementPerView: null, replies30d: 0, repliesPerDay: 0, medianReplyViews: null, repostShare: null, postsCapped: false, ...over,
  };
}
const peer = (handle: string, over: Partial<AccountMetrics>): PeerMetrics => ({ handle, displayName: null, curated: true, metrics: m(over) });

describe("computeBenchmark", () => {
  it("uses the 75th percentile of 9 peers", () => {
    const peers = Array.from({ length: 9 }, (_, i) => peer(`p${i}`, { medianViews: (i + 1) * 1000 }));
    const b = computeBenchmark(peers, null);
    expect(b).toMatchObject({ value: 7000, basis: "peers", peerCount: 9 });
    expect(b.handles).toHaveLength(9);
  });
  it("falls back to the competitor with fewer than 3 peers", () => {
    const b = computeBenchmark([peer("a", { medianViews: 1 }), peer("b", { medianViews: 2 })], m({ medianViews: 6200 }));
    expect(b).toMatchObject({ value: 6200, basis: "competitor" });
  });
  it("has no benchmark with 2 peers and no competitor", () => {
    const b = computeBenchmark([peer("a", { medianViews: 1 }), peer("b", { medianViews: 2 })], null);
    expect(b).toMatchObject({ value: null, basis: "none" });
  });
  it("ignores peers with unknown medians and uncurated peers", () => {
    const peers = [peer("a", { medianViews: 1 }), peer("b", { medianViews: null }), peer("c", { medianViews: 3 }), { ...peer("d", { medianViews: 9 }), curated: false }];
    expect(computeBenchmark(peers, null).basis).toBe("none");
  });
});

describe("computeLostReach", () => {
  const b = { value: 19000, basis: "peers" as const, peerCount: 9, handles: [] };
  it("multiplies the per-post gap by posts this month", () => {
    expect(computeLostReach(m({ medianViews: 6746, posts30d: 29 }), b)).toEqual({ perMonth: 355366, leading: false, benchmark: 19000, targetMedian: 6746, posts30d: 29 });
  });
  it("is zero and leading when ahead", () => {
    expect(computeLostReach(m({ medianViews: 20000 }), b)).toMatchObject({ perMonth: 0, leading: true });
  });
  it("is null without data", () => {
    expect(computeLostReach(m({ medianViews: null }), b)).toBeNull();
    expect(computeLostReach(m(), { ...b, value: null })).toBeNull();
  });
});

describe("peerRank", () => {
  it("ranks by median views", () => {
    const peers = [peer("a", { medianViews: 9000 }), peer("b", { medianViews: 7000 }), peer("c", { medianViews: 5000 })];
    expect(peerRank(m({ medianViews: 6746 }), peers)).toEqual({ rank: 3, of: 4 });
  });
  it("is null without target data or peers", () => {
    expect(peerRank(m({ medianViews: null }), [peer("a", { medianViews: 1 })])).toBeNull();
    expect(peerRank(m(), [])).toBeNull();
  });
});

describe("severity and gaps", () => {
  it("severityFor thresholds", () => {
    expect(severityFor(0.5)).toBe("high");
    expect(severityFor(0.2)).toBe("medium");
    expect(severityFor(0.19)).toBe("low");
  });
  it("measures cadence, replies and repost crowding, never the account against its own best posts", () => {
    const peers = [peer("a", { postsPerWeek: 10, repliesPerDay: 4 }), peer("b", { postsPerWeek: 14, repliesPerDay: 2 }), peer("c", { postsPerWeek: 2, repliesPerDay: 0 })];
    const gaps = measuredGapSizes(m({ medianViews: 500, p75Views: 1000, postsPerWeek: 5, repliesPerDay: 1, repostShare: 0.25 }), peers);
    const by = Object.fromEntries(gaps.map((g) => [g.type, g]));
    expect(by.hooks).toBeUndefined();
    expect(by.cadence.shortfall).toBeCloseTo(0.5, 10);
    expect(by.replies.shortfall).toBeCloseTo(0.5, 10);
    expect(by.repostCrowding).toMatchObject({ shortfall: 0.25, severity: "medium" });
    expect(gaps.find((g) => g.type === "topics")).toBeUndefined();
  });
  it("skips the replies gap when peers have no reply data (never treats unknown as 0)", () => {
    const peers = [peer("a", { repliesPerDay: null }), peer("b", { repliesPerDay: null })];
    const gaps = measuredGapSizes(m({ repliesPerDay: 1 }), peers);
    expect(gaps.find((g) => g.type === "replies")).toBeUndefined();
    const mixed = measuredGapSizes(m({ repliesPerDay: 1 }), [...peers, peer("c", { repliesPerDay: 4 })]);
    expect(mixed.find((g) => g.type === "replies")?.shortfall).toBeCloseTo(0.75, 10);
  });

  it("gives zero shortfall when a side is missing", () => {
    const gaps = measuredGapSizes(m({ medianViews: null, p75Views: null }), []);
    expect(gaps.every((g) => g.shortfall === 0)).toBe(true);
  });
});

describe("projectReach", () => {
  it("doubling posts doubles post reach", () => {
    const r = projectReach(m({ postsPerWeek: 7, medianViews: 1000 }), { postsPerWeek: 14, repliesPerDay: 0 });
    expect(r.deltaVsToday).toBeCloseTo(30100, 5);
    expect(r.monthlyViews).toBeCloseTo(60200, 5);
  });
  it("adds reply reach", () => {
    const r = projectReach(m({ postsPerWeek: 0, repliesPerDay: 0, medianReplyViews: 40 }), { postsPerWeek: 0, repliesPerDay: 2 });
    expect(r.deltaVsToday).toBe(2400);
  });
});
