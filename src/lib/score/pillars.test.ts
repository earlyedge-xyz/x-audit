import { describe, expect, it } from "vitest";
import type { AccountMetrics } from "@/lib/metrics/types";
import { formatRoi, scoreAccount, tierFor } from "./pillars";

const metrics = (o: Partial<AccountMetrics> = {}): AccountMetrics => ({
  posts30d: 20, postsPerWeek: 4.7, medianViews: 5000, p25Views: 3000, p75Views: 8000, bestPostId: null, worstPostId: null,
  medianLikes: 50, engagementPerView: 0.012, replies30d: 60, repliesPerDay: 2, medianReplyViews: 400, repostShare: 0.1,
  spikeShare: 0.3, medianEngagementRate: 0.012, repliesPer1kViews: 0.6, hookPassRate: 0.5,
  formats: [{ format: "text", posts: 10, medianViews: 4000 }, { format: "media", posts: 10, medianViews: 6000 }],
  replyMix: { external: 30, underOwnPosts: 20, ownThreads: 10 }, postsCapped: false, ...o,
});
const checked = { checked: true, list: [], xAffiliatesCount: null };

describe("tierFor", () => {
  it("maps the bands", () => {
    expect([0, 39, 40, 59, 60, 74, 75, 89, 90, 100].map(tierFor)).toEqual([
      "Weak", "Weak", "Developing", "Developing", "Competitive", "Competitive", "Strong", "Strong", "Elite", "Elite",
    ]);
  });
});

describe("scoreAccount", () => {
  it("adds 5 pillars of 20 into a 0-100 total", () => {
    const s = scoreAccount({ profile: { followers: 200_000 }, metrics: metrics(), repliesFetched: true }, checked);
    expect(s.pillars.map((p) => p.key)).toEqual(["reach", "engagement", "content", "replies", "affiliates"]);
    expect(s.pillars.every((p) => p.score >= 0 && p.score <= 20)).toBe(true);
    expect(s.total).toBe(Math.round(s.pillars.reduce((a, p) => a + p.score, 0)));
  });

  it("normalises reach by followers: big views on a huge audience still show the gap", () => {
    const big = scoreAccount({ profile: { followers: 2_000_000 }, metrics: metrics({ medianViews: 8000 }), repliesFetched: true }, checked);
    const small = scoreAccount({ profile: { followers: 20_000 }, metrics: metrics({ medianViews: 2000 }), repliesFetched: true }, checked);
    const reach = (s: typeof big) => s.pillars.find((p) => p.key === "reach")!.score;
    expect(reach(big)).toBeLessThan(reach(small));
  });

  it("penalises a month that rides on two spikes", () => {
    const steady = scoreAccount({ profile: { followers: 100_000 }, metrics: metrics({ spikeShare: 0.25 }), repliesFetched: true }, checked);
    const spiky = scoreAccount({ profile: { followers: 100_000 }, metrics: metrics({ spikeShare: 0.7 }), repliesFetched: true }, checked);
    const part = (s: typeof steady) => s.pillars[0].parts[1].points;
    expect(part(steady)).toBe(6);
    expect(part(spiky)).toBe(0);
  });

  it("penalises repost-heavy feeds", () => {
    const s = scoreAccount({ profile: { followers: 100_000 }, metrics: metrics({ repostShare: 0.5 }), repliesFetched: true }, checked);
    expect(s.pillars.find((p) => p.key === "content")!.parts[0].points).toBe(0);
  });

  it("scores unknown replies and unchecked affiliates conservatively, with a note", () => {
    const s = scoreAccount({ profile: { followers: 100_000 }, metrics: metrics({ repliesPerDay: null }), repliesFetched: false }, null);
    const replies = s.pillars.find((p) => p.key === "replies")!;
    const aff = s.pillars.find((p) => p.key === "affiliates")!;
    expect(replies.score).toBe(5);
    expect(aff.score).toBe(4);
    expect(replies.notes[0]).toMatch(/conservatively/);
  });

  it("flags no affiliate amplification, and rewards affiliates that amplify", () => {
    const none = scoreAccount({ profile: { followers: 100_000 }, metrics: metrics(), repliesFetched: true }, checked);
    expect(none.pillars[4].notes[0]).toMatch(/No active affiliate\/founder amplification detected/);
    const some = scoreAccount({ profile: { followers: 100_000 }, metrics: metrics(), repliesFetched: true }, {
      checked: true, xAffiliatesCount: null,
      list: [
        { handle: "founder", displayName: null, avatarUrl: null, followers: 40_000, posts30d: 30, amplifications: 5, source: "bio" },
        { handle: "labs", displayName: null, avatarUrl: null, followers: 20_000, posts30d: 10, amplifications: 2, source: "x-affiliate" },
      ],
    });
    expect(some.pillars[4].score).toBeGreaterThan(none.pillars[4].score);
    expect(some.pillars[4].score).toBe(20);
  });
});

describe("formatRoi", () => {
  it("is 1 when every post is in the best format and lower when the best format is underused", () => {
    expect(formatRoi([{ format: "media", posts: 5, medianViews: 900 }, { format: "text", posts: 0, medianViews: null }])).toBeNull();
    const r = formatRoi([{ format: "text", posts: 17, medianViews: 1000 }, { format: "thread", posts: 3, medianViews: 5000 }])!;
    expect(r.best.format).toBe("thread");
    expect(r.ratio).toBeCloseTo((17 * 1000 + 3 * 5000) / 20 / 5000);
  });
});

describe("formatRoi sample size", () => {
  it("ignores a format with fewer than 3 posts", () => {
    expect(formatRoi([{ format: "text", posts: 2, medianViews: 45000 }, { format: "media", posts: 30, medianViews: 23000 }, { format: "quote", posts: 13, medianViews: 21000 }])?.best.format).toBe("media");
  });
});
