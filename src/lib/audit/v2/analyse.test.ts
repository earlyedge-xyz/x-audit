import { describe, expect, it } from "vitest";
import { filterToKnownPostIds, topicsGapSize } from "./analyse";
import type { AnalysisSection } from "./schema";

const base: AnalysisSection = {
  summary: "s",
  categories: [],
  gaps: [],
  rewrites: [],
  topics: [],
  quickWins: [],
};
const gap = (type: AnalysisSection["gaps"][number]["type"], postIds: string[], title: string = type) => ({ type, title, explanation: "e", fix: "f", postIds });

describe("filterToKnownPostIds", () => {
  const known = new Set(["1", "2", "3"]);

  it("drops unknown ids and gaps left with no posts, except observations", () => {
    const out = filterToKnownPostIds({ ...base, gaps: [gap("hooks", ["1", "999"]), gap("cadence", ["888"]), gap("observation", ["777"])] }, known);
    expect(out.gaps).toEqual([gap("hooks", ["1"]), gap("observation", [])]);
  });

  it("keeps at most 2 observations", () => {
    const out = filterToKnownPostIds({ ...base, gaps: [gap("observation", [], "a"), gap("observation", [], "b"), gap("observation", [], "c")] }, known);
    expect(out.gaps.map((g) => g.title)).toEqual(["a", "b"]);
  });

  it("drops rewrites of unknown posts and nulls unknown 'beaten by' posts", () => {
    const out = filterToKnownPostIds(
      { ...base, rewrites: [{ postId: "1", rewrite: "r", why: "w", beatenByPostId: "404" }, { postId: "404", rewrite: "r", why: "w", beatenByPostId: null }] },
      known,
    );
    expect(out.rewrites).toEqual([{ postId: "1", rewrite: "r", why: "w", beatenByPostId: null }]);
  });

  it("drops topics with no known posts", () => {
    const out = filterToKnownPostIds(
      { ...base, topics: [{ topic: "a", targetPostIds: ["1"], competitorPostIds: ["x"], peerPostIds: [] }, { topic: "b", targetPostIds: ["y"], competitorPostIds: [], peerPostIds: [] }] },
      known,
    );
    expect(out.topics).toEqual([{ topic: "a", targetPostIds: ["1"], competitorPostIds: [], peerPostIds: [] }]);
  });
});

describe("topicsGapSize", () => {
  const views = new Map([["t1", 1000], ["t2", 1000], ["c1", 500], ["p1", 300], ["c2", 9999]]);
  it("topics gap sized from cited posts", () => {
    const g = topicsGapSize(
      [
        { topic: "owned by others", targetPostIds: [], competitorPostIds: ["c1"], peerPostIds: ["p1"] },
        { topic: "shared", targetPostIds: ["t1"], competitorPostIds: ["c2"], peerPostIds: [] },
      ],
      views,
      2000,
    );
    expect(g).toEqual({ type: "topics", shortfall: 0.4, severity: "medium" });
  });
  it("caps at 1 and is 0 without target views", () => {
    const topics = [{ topic: "x", targetPostIds: [], competitorPostIds: ["c2"], peerPostIds: [] }];
    expect(topicsGapSize(topics, views, 100).shortfall).toBe(1);
    expect(topicsGapSize(topics, views, 0).shortfall).toBe(0);
  });
});
