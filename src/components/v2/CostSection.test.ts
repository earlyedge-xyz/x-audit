import { describe, expect, it } from "vitest";
import { projectReach } from "@/lib/metrics/projection";
import { mockMeasure } from "@/lib/audit/v2/mock";
import { recommendedRhythm } from "./CostSection";

describe("recommendedRhythm", () => {
  it("starts the sliders at a target with a non-zero lift", () => {
    const m = mockMeasure("you", "them");
    const rec = recommendedRhythm(m);
    expect(rec.why.length).toBeGreaterThan(0);
    expect(projectReach(m.target.metrics, rec).deltaVsToday).toBeGreaterThan(0);
  });
  it("replaces reposts with posts and lifts replies to the peer top quarter", () => {
    const m = mockMeasure("you", "them");
    m.target.metrics = { ...m.target.metrics, postsPerWeek: 3, reposts30d: 12, repliesPerDay: 0.5, medianReplyViews: 200 };
    m.peerQuartiles = { ...m.peerQuartiles!, repliesPerDay: { median: 2, p75: 3.2 } };
    expect(recommendedRhythm(m)).toEqual({ postsPerWeek: 6, repliesPerDay: 4, why: ["swap your ~3 reposts a week for original posts", "reply 4 times a day, the peer top quarter"] });
  });
  it("falls back to a 25% posting lift when there's nothing to swap", () => {
    const m = mockMeasure("you", "them");
    m.target.metrics = { ...m.target.metrics, postsPerWeek: 2, reposts30d: 0, repostShare: 0, repliesPerDay: 9 };
    expect(recommendedRhythm(m)).toMatchObject({ postsPerWeek: 3, why: ["post 3 times a week (+25%)"] });
  });
});

describe("recommendedRhythm keeps today's replies", () => {
  it("never starts the replies slider below the current rate", () => {
    const m = mockMeasure("you", "them");
    m.target.metrics = { ...m.target.metrics, repliesPerDay: 0.3 };
    m.peerQuartiles = { ...m.peerQuartiles!, repliesPerDay: { median: 0.2, p75: 0.5 } };
    expect(recommendedRhythm(m).repliesPerDay).toBe(0.3);
  });
});
