import { describe, expect, it } from "vitest";
import { computeAccountMetrics, median, percentile } from "./account";
import type { AccountData, ScrapedPost } from "./types";

const NOW = new Date("2026-12-20T12:00:00Z");
const daysAgo = (d: number) => new Date(NOW.getTime() - d * 86_400_000).toISOString();

function post(id: string, views: number | null, ageDays: number, kind: ScrapedPost["kind"] = "post"): ScrapedPost {
  return { id, url: `https://x.com/a/status/${id}`, text: `post ${id}`, createdAt: daysAgo(ageDays), kind, views, likes: 10, replies: 1, reposts: 2, quotes: 0, bookmarks: 0 };
}

function data(posts: ScrapedPost[], replies: ScrapedPost[] = [], repostCount: number | null = 0): AccountData {
  return { profile: { handle: "a", displayName: "A", bio: null, followers: 100, avatarUrl: null }, posts, replies, repostCount, fetchedAt: NOW.toISOString() };
}

describe("percentile / median", () => {
  it("interpolates linearly", () => {
    expect(percentile([1, 2, 3, 4], 0.75)).toBe(3.25);
    expect(percentile([4, 1, 3, 2], 0.75)).toBe(3.25);
  });
  it("returns null when empty", () => {
    expect(percentile([], 0.5)).toBeNull();
    expect(median([])).toBeNull();
  });
  it("median of odd list", () => expect(median([3, 1, 2])).toBe(2));
});

describe("computeAccountMetrics", () => {
  it("metrics: excludes reposts and old posts", () => {
    const m = computeAccountMetrics(
      data([post("1", 100, 1), post("2", 200, 5), post("3", 900, 10), post("old", 5000, 40), post("rp", 99999, 2, "repost")]),
      NOW,
    );
    expect(m.posts30d).toBe(3);
    expect(m.medianViews).toBe(200);
    expect(m.bestPostId).toBe("3");
    expect(m.worstPostId).toBe("1");
    expect(m.postsPerWeek).toBeCloseTo(0.7, 5);
  });

  it("normalise: unknown views are excluded from medians, not counted as 0", () => {
    const m = computeAccountMetrics(data([post("1", 100, 1), post("2", null, 2), post("3", 300, 3)]), NOW);
    expect(m.posts30d).toBe(3);
    expect(m.medianViews).toBe(200);
    expect(m.worstPostId).toBe("1");
  });

  it("metrics: replies", () => {
    const replies = Array.from({ length: 30 }, (_, i) => post(`r${i}`, 50, i % 29, "reply"));
    const m = computeAccountMetrics(data([], replies), NOW);
    expect(m.replies30d).toBe(30);
    expect(m.repliesPerDay).toBe(1);
    expect(m.medianReplyViews).toBe(50);
  });

  it("metrics: empty account", () => {
    const m = computeAccountMetrics(data([]), NOW);
    expect(m.posts30d).toBe(0);
    expect(m.medianViews).toBeNull();
    expect(m.bestPostId).toBeNull();
    expect(m.engagementPerView).toBeNull();
  });

  it("repostShare", () => {
    const own = Array.from({ length: 29 }, (_, i) => post(`p${i}`, 10, 1));
    expect(computeAccountMetrics(data(own, [], 31), NOW).repostShare).toBeCloseTo(31 / 60, 10);
    expect(computeAccountMetrics(data(own, [], null), NOW).repostShare).toBeNull();
  });

  it("leaves reply numbers unknown when replies weren't fetched", () => {
    const m = computeAccountMetrics({ ...data([post("1", 100, 1)]), repliesFetched: false }, NOW);
    expect(m.repliesPerDay).toBeNull();
    expect(m.replies30d).toBeNull();
    expect(m.medianReplyViews).toBeNull();
  });

  it("measures rhythm over the span covered when the fetch was capped", () => {
    const posts = Array.from({ length: 30 }, (_, i) => post(`c${i}`, 100, i * 0.3));
    const m = computeAccountMetrics({ ...data(posts), postsCapped: true, postsCoveredFrom: daysAgo(10) }, NOW);
    expect(m.postsCapped).toBe(true);
    expect(m.posts30d).toBe(30);
    expect(m.postsPerWeek).toBeCloseTo(21, 5);
  });

  it("engagementPerView over posts with known views", () => {
    const m = computeAccountMetrics(data([post("1", 100, 1), post("2", null, 1)]), NOW);
    expect(m.engagementPerView).toBeCloseTo(13 / 100, 10);
  });
});
