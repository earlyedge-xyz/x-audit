import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { mockMeasure } from "@/lib/audit/v2/mock";
import { ANALYSIS_SYSTEM, baselineLine, buildAnalysisPrompt, hookPatternLines } from "@/lib/audit/v2/prompt";
import { gradeFor } from "@/lib/audit/scoring";
import { summariseAudits } from "@/lib/audit/summary";
import { bioHandles, mergeAffiliates } from "./affiliates";
import { FALLBACK_CALIBRATION } from "./fallback";
import { affiliatesFor, calibration, cohortFor, cohorts, featuredHandles, hooksFor, loadOrFallback, type HookPattern } from ".";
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
    ["weights that don't total 100", (f) => (f["calibration.json"].pillarWeights.hooks += 1), "add up to 100"],
    ["tiers out of order", (f) => f["calibration.json"].tiers.reverse(), "highest to lowest"],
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
    for (const [i, t] of calibration.tiers.entries()) {
      expect(gradeFor(t.min)).toBe(t.grade);
      if (i) expect(gradeFor(calibration.tiers[i - 1].min - 1)).toBe(t.grade);
    }
  });

  it("suggests featured peers", () => {
    expect(featuredHandles().length).toBeGreaterThan(0);
  });
});

describe("cohortFor", () => {
  const id = (handle: string, chain: string, category: string) => cohortFor({ handle, chain, category }, cohorts)?.id ?? null;
  it("uses the account's own cohort, whatever its tags", () => {
    expect(id("@OndoFinance", "solana", "dex")).toBe("rwa");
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
  it("quotes the rubric bands from the data", () => {
    for (const b of calibration.rubric) expect(ANALYSIS_SYSTEM).toContain(`${b.min ? `${b.min}-${b.max}` : `under ${b.max + 1}`} = ${b.label}`);
  });
  it("mentions only measured baselines", () => {
    const none = { medianReachRate: null, topQuartileReachRate: null, medianEngagementRate: null, medianPostsPerWeek: null, medianRepliesPerDay: null };
    expect(baselineLine(none)).toBe("");
    expect(baselineLine({ ...none, medianReachRate: 0.05 })).toContain("5.00% of followers");
    expect(buildAnalysisPrompt(mockMeasure("a_target", "a_rival"))).toContain("TARGET posts:");
  });
});

describe("affiliates", () => {
  it("finds handles in a bio, not emails, URLs or the account itself", () => {
    expect(bioHandles("Built by @Alice & @bob_1. @alice again, @Me, hi@mail.com, t.me/@chan", "me")).toEqual(["Alice", "bob_1"]);
    expect(bioHandles(null, "me")).toEqual([]);
  });
  it("merges the curated map with the bio without duplicates", () => {
    expect(mergeAffiliates("proj", "by @ALICE, backed by @fund", [{ handle: "alice", role: "founder", note: "CEO" }, { handle: "sub", role: "sub-brand" }])).toEqual([
      { handle: "alice", role: "founder", note: "CEO", inBio: true },
      { handle: "sub", role: "sub-brand", note: null, inBio: false },
      { handle: "fund", role: null, note: null, inBio: true },
    ]);
  });
  it("looks up case-insensitively and ignores object built-ins", () => {
    expect(affiliatesFor("@JupiterExchange").map((a) => a.handle)).toContain("JupiterLend");
    expect(affiliatesFor("constructor")).toEqual([]);
  });
  it("reaches the measured report", () => {
    expect(mockMeasure("JupiterExchange", "orca_so").affiliates.target).toContainEqual(expect.objectContaining({ handle: "JupiterLend", role: "sub-brand" }));
  });
});

describe("summariseAudits", () => {
  const row = (targetHandle: string, overallScore: number) => ({ targetHandle, competitorHandle: "orca_so", overallScore, provider: "v2", createdAt: new Date("2026-12-20T00:00:00Z") });
  it("summarises scores, tiers and unknown handles", () => {
    const s = summariseAudits([row("new_a", 40), row("kamino", 60), row("new_b", 80), row("new_b", 100)]);
    expect(s).toMatchObject({ windowDays: 7, totalAudits: 4, unclassifiedHandles: ["new_b", "new_a"] });
    expect(s.scoreDistribution).toMatchObject({ min: 40, p25: 55, median: 70, p75: 85, max: 100 });
    expect(Object.values(s.scoreDistribution.tiers).reduce((a, b) => a + b, 0)).toBe(4);
    expect(s.recentPairs[0]).toEqual({ targetHandle: "new_a", competitorHandle: "orca_so", overallScore: 40, createdAt: "2026-12-20T00:00:00.000Z" });
  });
  it("caps pairs at 100 and handles an empty week", () => {
    expect(summariseAudits(Array.from({ length: 120 }, () => row("x", 1))).recentPairs).toHaveLength(100);
    expect(summariseAudits([]).scoreDistribution).toMatchObject({ min: null, median: null, max: null });
  });
});
