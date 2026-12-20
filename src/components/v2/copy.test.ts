import { describe, expect, it } from "vitest";
import { benchmarkLabel, costHeadline, formatViews, sectionState } from "./copy";
import type { AuditV2Report } from "@/lib/audit/v2/schema";

describe("formatViews", () => {
  it("formats", () => {
    expect(formatViews(6746)).toBe("6.7K");
    expect(formatViews(355366)).toBe("355K");
    expect(formatViews(1250000)).toBe("1.3M");
    expect(formatViews(19000)).toBe("19K");
    expect(formatViews(842)).toBe("842");
    expect(formatViews(999_700)).toBe("1M");
  });
});

const lost = { perMonth: 355366, leading: false, benchmark: 19000, targetMedian: 6746, posts30d: 29 };

describe("costHeadline", () => {
  it("states the maths against peers", () => {
    const c = costHeadline(lost, { value: 19000, basis: "peers", peerCount: 9, handles: ["a", "b", "c", "d"] }, "Solana lending & credit projects");
    expect(c.headline).toContain("355K views");
    expect(c.maths).toContain("top quarter of 9 accounts");
    expect(c.maths).toContain("× 29 posts");
    expect(c.maths).toContain("@a, @b, @c");
  });
  it("labels a competitor stand-in", () => {
    const c = costHeadline(lost, { value: 19000, basis: "competitor", peerCount: 1, handles: ["orca_so"] }, "x");
    expect(c.maths).toContain("Compared with @orca_so (not enough peers yet)");
  });
  it("says when the account leads", () => {
    const c = costHeadline({ ...lost, perMonth: 0, leading: true }, { value: 5000, basis: "peers", peerCount: 9, handles: [] }, "Solana DEX projects");
    expect(c.headline).toBe("You lead Solana DEX projects on views per post");
  });
});

describe("benchmarkLabel", () => {
  it("names the basis", () => {
    expect(benchmarkLabel({ value: 1, basis: "peers", peerCount: 4, handles: [] })).toBe("Top quarter of 4 peers (based on 4 peers)");
    expect(benchmarkLabel({ value: 1, basis: "peers", peerCount: 9, handles: [] })).toBe("Top quarter of 9 peers");
    expect(benchmarkLabel({ value: 1, basis: "competitor", peerCount: 0, handles: ["orca_so"] })).toBe("@orca_so (stand-in: not enough peers yet)");
  });
});

describe("sectionState", () => {
  const r = (measured: unknown) => ({ measured }) as AuditV2Report;
  it("pending without measured data", () => expect(sectionState(r(null))).toBe("pending"));
  it("metrics: empty account", () => expect(sectionState(r({ target: { metrics: { posts30d: 0, medianViews: null } } }))).toBe("empty"));
  it("ready with posts", () => expect(sectionState(r({ target: { metrics: { posts30d: 3, medianViews: 10 } } }))).toBe("ready"));
});

