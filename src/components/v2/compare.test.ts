import { describe, expect, it } from "vitest";
import { pickComparisons } from "./compare";

const metrics = (over: Record<string, unknown> = {}) => ({
  posts30d: 21, postsPerWeek: 4.9, medianViews: 3000, p25Views: 1000, p75Views: 5000, bestPostId: "b", worstPostId: "w",
  medianLikes: 30, engagementPerView: 0.012, replies30d: 9, repliesPerDay: 0.3, medianReplyViews: 200, repostShare: 0.1, postsCapped: false,
  ...over,
});
const side = (handle: string, followers: number | null, m: Record<string, unknown>, bestViews = 9000) => ({
  profile: { handle, followers },
  metrics: metrics(m),
  posts: [{ id: "b", views: bestViews }],
});

describe("pickComparisons", () => {
  it("picks the three biggest differences, one per family, biggest first", () => {
    // reach: views/follower 3.8x beats views/post 3.6x (same family, so only one shows); replies 2.7x; posts/week 2.4x
    const out = pickComparisons(
      side("kamino", 209000, {}),
      side("orca_so", 198000, { medianViews: 10800, postsPerWeek: 11.9, repliesPerDay: 0.8, medianLikes: 30, engagementPerView: 0.012 }),
    );
    expect(out.map((c) => c.key)).toEqual(["viewsPerFollower", "repliesPerDay", "postsPerWeek"]);
    expect(out[0]).toMatchObject({ you: "1.4%", them: "5.5%", leader: "them", headline: "@orca_so reaches 3.8× more of their followers per post" });
    expect(out[2].headline).toBe("@orca_so posts 2.4× as often as you");
  });

  it("compares views per post when followers are unknown", () => {
    const out = pickComparisons(side("kamino", null, {}), side("orca_so", null, { medianViews: 10800 }));
    expect(out[0]).toMatchObject({ key: "medianViews", you: "3K", them: "10.8K", headline: "@orca_so gets 3.6× your views per post" });
  });

  it("phrases a lead and treats unknown numbers as not comparable", () => {
    const out = pickComparisons(
      side("kamino", null, { postsPerWeek: 14, repliesPerDay: null }),
      side("orca_so", null, { postsPerWeek: 2, repliesPerDay: 5 }),
    );
    expect(out.map((c) => c.key)).not.toContain("repliesPerDay");
    expect(out.map((c) => c.key)).not.toContain("followers");
    expect(out[0]).toMatchObject({ key: "postsPerWeek", leader: "you", headline: "You post 7× as often as @orca_so" });
  });

  it("says when the two are level and never returns more than three", () => {
    const out = pickComparisons(side("a", 100, {}), side("b", 100, {}));
    expect(out.length).toBe(3);
    expect(out[0].leader).toBe("level");
    expect(out[0].headline).toMatch(/^Level with @b/);
  });

  it("handles a zero on one side", () => {
    const out = pickComparisons(side("a", 1000, { repliesPerDay: 0 }), side("b", 1000, { repliesPerDay: 4 }));
    expect(out[0]).toMatchObject({ key: "repliesPerDay", leader: "them", you: "0", them: "4.0", headline: "@b replies 4.0 times a day; you don't reply" });
  });
});

describe("quiet competitor fallback", () => {
  it("benchmarks against the peer top quarter, and names it", async () => {
    const { compareAgainstPeers } = await import("./compare");
    const you = { profile: { handle: "Ondo", followers: 300_000 }, metrics: { postsPerWeek: 5, medianViews: 6000, medianLikes: 40, engagementPerView: 0.006, repliesPerDay: 0.2, bestPostId: null }, posts: [] };
    const q = {
      medianViews: { median: 8000, p75: 15000 }, viewsPerFollower: { median: 0.04, p75: 0.08 }, postsPerWeek: { median: 6, p75: 9 },
      repliesPerDay: { median: 2, p75: 4 }, engagementPerView: { median: 0.01, p75: 0.015 }, medianLikes: { median: 60, p75: 120 },
    };
    const out = compareAgainstPeers(you, q, "the peer top quarter");
    expect(out).toHaveLength(3);
    expect(out.every((c) => c.leader === "them")).toBe(true);
    expect(out[0].headline).toMatch(/^The peer top quarter /);
    expect(out.find((c) => c.key === "viewsPerFollower")?.them).toBe("8.0%");
    expect(out.some((c) => c.key === "followers" || c.key === "bestPost")).toBe(false);
  });
});
