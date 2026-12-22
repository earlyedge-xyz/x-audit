import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { mockMeasure } from "@/lib/audit/v2/mock";
import { buildAnalysisPrompt, hookPatternLines } from "@/lib/audit/v2/prompt";
import { gradeFor, rubricText } from "@/lib/audit/scoring";
import { summariseAudits } from "@/lib/audit/summary";
import { tierFor } from "@/lib/score/pillars";
import { makePeer } from "@/test/fixtures";
import { FALLBACK_CALIBRATION } from "./fallback";
import { affiliatesFor, allPeers, calibration, cohortFor, featuredHandles, hooksFor, loadOrFallback, type Cohort, type HookPattern, type Peer } from ".";
import { CalibrationFileSchema, INTELLIGENCE_FILES, intelligenceErrors, type IntelligenceFile } from "./schemas";

const read = () =>
  Object.fromEntries(Object.keys(INTELLIGENCE_FILES).map((n) => [n, JSON.parse(readFileSync(path.join(process.cwd(), "data/audit-intelligence", n), "utf8"))])) as Record<IntelligenceFile, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

const pattern = (over: Partial<HookPattern> = {}): HookPattern => ({ vertical: "rwa", format: "text", patternName: "Number first", whyItWorks: "Concrete.", exampleHandle: "someone", ...over });

describe("validation", () => {
  it("accepts the committed files", () => {
    expect(intelligenceErrors(read())).toEqual([]);
  });

  it.each<[string, (f: ReturnType<typeof read>) => void, string]>([
    ["percentages instead of fractions", (f) => (f["cohorts.json"].cohorts[0].baselines.medianReachRate = 5), "cohorts.0.baselines.medianReachRate"],
    ["a peer in two cohorts", (f) => f["cohorts.json"].cohorts[1].peers.push({ ...f["cohorts.json"].cohorts[0].peers[0] }), "listed more than once"],
    ["unknown keys", (f) => (f["cohorts.json"].cohorts[0].peers[0].folowers = 1), "folowers"],
    ["affiliate keys with @", (f) => (f["affiliates.json"]["@Kamino"] = { updatedAt: "2026-01-01", affiliates: [] }), "affiliates.json"],
    ["weights that don't total 100", (f) => (f["calibration.json"].pillarWeights.reach += 1), "add up to 100"],
    ["tiers out of order", (f) => f["calibration.json"].tiers.reverse(), "highest to lowest"],
    ["renamed tiers", (f) => (f["calibration.json"].tiers[0].label = "Legendary"), "calibration.json: tiers"],
    ["a log measure starting at 0", (f) => (f["calibration.json"].measures.reachRate.zero = 0), "0 < zero < full"],
    ["a hook for an unknown vertical", (f) => f["winning-hooks.json"].patterns.push(pattern({ vertical: "nope" })), "not a cohort id"],
    ["a non-X example link", (f) => f["winning-hooks.json"].patterns.push(pattern({ exampleUrl: "https://evil.example/status/1" })), "exampleUrl"],
  ])("rejects %s", (_, edit, message) => {
    const f = read();
    edit(f);
    expect(intelligenceErrors(f).join("\n")).toContain(message);
  });
});

describe("loader", () => {
  it("uses the fallback for an invalid file", () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(loadOrFallback("calibration.json", CalibrationFileSchema, { tiers: [] }, FALLBACK_CALIBRATION)).toBe(FALLBACK_CALIBRATION);
    expect(log).toHaveBeenCalledOnce();
    log.mockRestore();
    expect(CalibrationFileSchema.safeParse(FALLBACK_CALIBRATION).success).toBe(true);
  });

  it("grades from the tiers in the data", () => {
    for (const t of calibration.tiers) expect(tierFor(t.min)).toBe(t.label);
    for (const t of calibration.grokOnlyRubric.tiers) expect(gradeFor(t.min)).toBe(t.grade);
  });

  it("suggests featured peers", () => {
    expect(featuredHandles().length).toBeGreaterThan(0);
  });
});

describe("cohortFor", () => {
  const cohort = (id: string, ...peers: Partial<Peer>[]): Cohort => ({
    id,
    label: id,
    updatedAt: "2026-01-01",
    baselines: { medianReachRate: null, topQuartileReachRate: null, medianEngagementRate: null, medianPostsPerWeek: null, medianRepliesPerDay: null },
    peers: peers.map((p, i) => makePeer({ handle: `${id.replace("-", "_")}_${i}`, ...p })),
  });
  // RWA sits in one cohort; liquid staking is split by chain.
  const cohorts = [
    cohort("rwa", { handle: "Listed_RWA", chain: "ethereum", category: "rwa" }),
    cohort("solana-defi", { chain: "solana", category: "dex" }, { chain: "solana", category: "lst-restaking" }),
    cohort("eth-defi", { chain: "ethereum", category: "lst-restaking" }),
    cohort("base-defi", { chain: "base", category: "dex" }),
  ];
  const id = (handle: string, chain: string, category: string) => cohortFor({ handle, chain, category }, cohorts)?.id ?? null;
  it("uses the account's own cohort, whatever its tags", () => {
    expect(id("@listed_rwa", "solana", "dex")).toBe("rwa");
    expect(id("@not_listed", "solana", "dex")).toBe("solana-defi");
  });
  it("places unlisted accounts with similar peers", () => {
    expect(id("new1", "solana", "dex")).toBe("solana-defi");
    expect(id("new1", "base", "rwa")).toBe("rwa");
    expect(id("new1", "base", "lst-restaking")).toBe("base-defi");
    expect(id("new1", "other", "other")).toBeNull();
  });
});

describe("prompt", () => {
  it("picks the vertical's patterns first, then general ones", () => {
    const list = [pattern({ vertical: "general", patternName: "G" }), pattern({ vertical: "infra", patternName: "I" }), pattern({ patternName: "R" })];
    expect(hooksFor("rwa", 6, list).map((p) => p.patternName)).toEqual(["R", "G"]);
    expect(hooksFor(null, 6, list).map((p) => p.patternName)).toEqual(["G"]);
  });
  it("lists patterns, and leaves the section out when there are none", () => {
    expect(hookPatternLines([pattern()])).toContain("- Number first (text, e.g. @someone): Concrete.");
    expect(hookPatternLines([])).toBe("");
  });
  it("quotes the Grok-only rubric from the data", () => {
    for (const b of calibration.grokOnlyRubric.rubric) expect(rubricText()).toContain(b.detail);
  });
  it("builds with and without patterns", () => {
    expect(buildAnalysisPrompt(mockMeasure("a_target", "a_rival"))).toContain("TARGET posts:");
  });
});

describe("affiliates", () => {
  it("looks up case-insensitively and ignores object built-ins", () => {
    const [key, entry] = Object.entries<{ affiliates: unknown[] }>(read()["affiliates.json"])[0];
    expect(affiliatesFor(`@${key.toUpperCase()}`)).toEqual(entry.affiliates);
    expect(affiliatesFor("constructor")).toEqual([]);
  });
});

describe("summariseAudits", () => {
  const listed = allPeers[0].handle;
  const row = (targetHandle: string, overallScore: number, grade = "Weak") => ({ targetHandle, competitorHandle: listed, overallScore, grade, provider: "v2", createdAt: new Date("2026-12-20T00:00:00Z") });
  it("summarises scores, tiers and unknown handles", () => {
    const s = summariseAudits([row("new_a", 40), row(listed, 60), row("new_b", 80), row("new_b", 100)]);
    expect(s).toMatchObject({ windowDays: 7, totalAudits: 4, unclassifiedHandles: ["new_b", "new_a"] });
    expect(s.scoreDistribution).toMatchObject({ min: 40, p25: 55, median: 70, p75: 85, max: 100 });
    expect(Object.values(s.scoreDistribution.tiers).reduce((a, b) => a + b, 0)).toBe(4);
    expect(s.recentPairs[0]).toEqual({ targetHandle: "new_a", competitorHandle: listed, overallScore: 40, createdAt: "2026-12-20T00:00:00.000Z" });
  });
  it("leaves other scoring scales out of the distribution, but not out of the pairs", () => {
    const s = summariseAudits([row("a", 90, "Elite"), row("b", 10, "F")]);
    expect(s.scoreDistribution).toMatchObject({ min: 90, max: 90 });
    expect(s).toMatchObject({ totalAudits: 2 });
    expect(s.recentPairs).toHaveLength(2);
  });
  it("caps pairs at 100 and handles an empty week", () => {
    expect(summariseAudits(Array.from({ length: 120 }, () => row("x", 1))).recentPairs).toHaveLength(100);
    expect(summariseAudits([]).scoreDistribution).toMatchObject({ min: null, median: null, max: null });
  });
});
