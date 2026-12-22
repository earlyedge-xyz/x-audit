import { beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRepo } from "@/test/memoryRepo";
import { makeData, makePost } from "@/test/fixtures";
import type { AccountData } from "@/lib/metrics/types";
import type { StoredAudit } from "@/lib/repositories/types";

const mocks = vi.hoisted(() => ({ fetchAccounts: vi.fn(), grokJson: vi.fn(), providerRun: vi.fn() }));
vi.mock("@/lib/apify/client", async (orig) => ({ ...(await orig<typeof import("@/lib/apify/client")>()), fetchAccounts: mocks.fetchAccounts }));
vi.mock("@/lib/grok/json", async (orig) => ({ ...(await orig<typeof import("@/lib/grok/json")>()), grokJson: mocks.grokJson }));
// No curated affiliates, so affiliates.json can't add accounts to fetch.
vi.mock("@/lib/intelligence", async (orig) => ({ ...(await orig<typeof import("@/lib/intelligence")>()), affiliatesFor: () => [] }));
vi.mock("@/lib/providers", () => ({
  isMockMode: () => false,
  getAuditProvider: () => ({ name: "grok-x-search-v3", mode: "qualitative", runAudit: mocks.providerRun }),
}));

const { startAudit, runPipeline, retryAnalysis, effectiveStatus } = await import("./pipeline");
const { AccountNotFoundError } = await import("@/lib/apify/client");
const { buildMockAudit } = await import("@/lib/providers/mock");

const iso = (daysAgo: number) => new Date(Date.now() - daysAgo * 86_400_000).toISOString();

function accounts(handles: string[]): Map<string, AccountData> {
  const m = new Map<string, AccountData>();
  for (const h of handles) {
    const k = h.toLowerCase();
    const posts = Array.from({ length: 10 }, (_, i) => makePost(`${k.length}${i}${k.charCodeAt(0)}`, 1000 * (i + 1), iso(i * 2 + 1)));
    m.set(k, { ...makeData(h, posts, { repliesFetched: true }), amplified: {} });
  }
  return m;
}

function analysisFor(): unknown {
  return {
    summary: "Blunt summary.",
    categories: ["positioning", "hooks", "narrativeGap", "cadence"].map((key) => ({ key, score: 70, verdict: "ok" })),
    gaps: [
      { type: "hooks", title: "Weak hooks", explanation: "e", fix: "f", postIds: ["unknown-id"] },
      { type: "cadence", title: "Slow", explanation: "e", fix: "f", postIds: [] },
      { type: "observation", title: "Note", explanation: "e", fix: "f", postIds: [] },
    ],
    rewrites: [],
    topics: [],
    quickWins: [1, 2, 3].map((i) => ({ title: `w${i}`, detail: "d", timing: "Days 1-3" })),
  };
}

let repo: MemoryRepo;
beforeEach(() => {
  repo = new MemoryRepo();
  mocks.fetchAccounts.mockReset();
  mocks.grokJson.mockReset();
  mocks.providerRun.mockReset();
  process.env.APIFY_TOKEN = "t";
  mocks.fetchAccounts.mockImplementation(async (handles: string[]) => accounts(handles));
  mocks.grokJson.mockImplementation(async (o: { schemaName: string }) => {
    if (o.schemaName === "classification") return { chain: "solana", category: "lending-credit" };
    if (o.schemaName === "peer_suggestions") return { handles: [] };
    return analysisFor();
  });
});

const params = { targetHandle: "@Kamino", competitorHandle: "orca_so", ipHash: "ip1" };

describe("startAudit", () => {
  it("startAudit: in-flight dedupe", async () => {
    const a = await startAudit(params, repo);
    const b = await startAudit({ ...params, targetHandle: "kamino" }, repo);
    expect(b.id).toBe(a.id);
    expect(a.inFlight).toBeUndefined();
    expect(b.inFlight).toBe(true);
    expect(repo.audits.size).toBe(1);
    expect((await repo.getAuditById(a.id))?.status).toBe("fetching");
  });

  it("serves a complete audit from the cache", async () => {
    const a = await startAudit(params, repo);
    await runPipeline(a.id, repo);
    const b = await startAudit(params, repo);
    expect(b).toEqual({ id: a.id, cached: true });
  });

  it("rate limits uncached audits", async () => {
    for (let i = 0; i < 5; i++) await startAudit({ ...params, competitorHandle: `rival${i}` }, repo);
    await expect(startAudit({ ...params, competitorHandle: "rival9" }, repo)).rejects.toMatchObject({ code: "RATE_LIMITED" });
  });
});

describe("effectiveStatus", () => {
  it("status: stale row becomes failed", () => {
    const now = new Date();
    const row = { status: "fetching", updatedAt: new Date(now.getTime() - 6 * 60_000) } as StoredAudit;
    expect(effectiveStatus(row, now)).toBe("failed");
    expect(effectiveStatus({ ...row, updatedAt: new Date(now.getTime() - 2 * 60_000) }, now)).toBe("fetching");
    expect(effectiveStatus({ ...row, status: "complete" }, now)).toBe("complete");
  });
});

describe("runPipeline", () => {
  it("runPipeline happy path", async () => {
    const { id } = await startAudit(params, repo);
    await runPipeline(id, repo);
    expect(repo.statusLog).toEqual(["fetching", "measured", "analyzing", "complete"]);
    const a = (await repo.getAuditById(id))!;
    const r = a.report as import("./schema").AuditV2Report;
    expect(r.measured?.target.profile.handle).toBe("Kamino");
    expect(r.measured?.lostReach).not.toBeNull();
    expect(r.analysis?.gaps.map((g) => g.type)).toEqual(["observation"]);
    // The score is the measured 100-point rubric, not the model's.
    expect(r.overallScore).toBe(r.measured!.scores!.target.total);
    expect(r.grade).toBe(r.measured!.scores!.target.tier);
    expect(a.overallScore).toBe(r.overallScore);
    expect(r.measured!.scores!.target.pillars).toHaveLength(5);
    expect(mocks.fetchAccounts).toHaveBeenCalledTimes(1);
    expect(mocks.fetchAccounts.mock.calls[0][1]).toMatchObject({ purpose: "audit", postsPerAccount: 150, repliesPerAccount: 50, includeReposts: true });
    expect(repo.snapshots.map((s) => s.handle).sort()).toEqual(["kamino", "orca_so"]);
  });

  it("reuses fresh snapshots (switching competitor only fetches the new one)", async () => {
    const first = await startAudit(params, repo);
    await runPipeline(first.id, repo);
    const second = await startAudit({ ...params, competitorHandle: "MarginFi" }, repo);
    await runPipeline(second.id, repo);
    expect(mocks.fetchAccounts.mock.calls[1][0]).toEqual(["MarginFi"]);
  });

  it("refetches snapshots saved before post formats were recorded", async () => {
    for (const h of ["Kamino", "orca_so"]) {
      const old = { ...accounts([h]).get(h.toLowerCase())! };
      delete old.amplified;
      await repo.saveSnapshot(h, "audit", old, (await import("@/lib/metrics/account")).computeAccountMetrics(old, new Date()));
    }
    const { id } = await startAudit(params, repo);
    await runPipeline(id, repo);
    expect(mocks.fetchAccounts.mock.calls[0][0]).toEqual(["Kamino", "orca_so"]);
  });

  it("re-runs a cached report made before the 100-point scoring", async () => {
    const a = await startAudit(params, repo);
    await runPipeline(a.id, repo);
    const stored = repo.audits.get(a.id)!;
    const report = stored.report as import("./schema").AuditV2Report;
    repo.audits.set(a.id, { ...stored, report: { ...report, measured: { ...report.measured!, scores: undefined as never } } });
    const b = await startAudit(params, repo);
    expect(b.cached).toBe(false);
    expect(b.id).not.toBe(a.id);
  });

  it("runPipeline budget exhausted", async () => {
    await repo.recordApifyUsage({ month: new Date().toISOString().slice(0, 7), purpose: "audit", rows: 1, costUsd: 3 });
    mocks.providerRun.mockResolvedValue({ audit: buildMockAudit("Kamino", "orca_so"), exactMetrics: null, sources: [], model: "grok", verification: null });
    const { id } = await startAudit(params, repo);
    await runPipeline(id, repo);
    const a = (await repo.getAuditById(id))!;
    const r = a.report as import("./schema").AuditV2Report;
    expect(a.status).toBe("complete");
    expect(r.fallback).toBe("grok-only");
    expect(r.v1Report?.schemaVersion).toBe(1);
    expect(mocks.fetchAccounts).not.toHaveBeenCalled();
  });

  it("runPipeline account not found", async () => {
    mocks.fetchAccounts.mockRejectedValue(new AccountNotFoundError("Kamino", "suspended"));
    const { id } = await startAudit(params, repo);
    await runPipeline(id, repo);
    const a = (await repo.getAuditById(id))!;
    expect(a.status).toBe("failed");
    expect(a.stageError).toContain("@Kamino");
  });

  it("keeps measured data when analysis fails, and retry finishes it", async () => {
    mocks.grokJson.mockImplementation(async (o: { schemaName: string }) => {
      if (o.schemaName === "analysis") throw new Error("model down");
      return o.schemaName === "classification" ? { chain: "solana", category: "dex" } : { handles: [] };
    });
    const { id } = await startAudit(params, repo);
    await runPipeline(id, repo);
    let a = (await repo.getAuditById(id))!;
    expect(a.status).toBe("failed");
    expect((a.report as import("./schema").AuditV2Report).measured).not.toBeNull();

    mocks.grokJson.mockImplementation(async () => analysisFor());
    await retryAnalysis(id, repo);
    a = (await repo.getAuditById(id))!;
    expect(a.status).toBe("complete");
    expect(a.grade).toBe((a.report as import("./schema").AuditV2Report).measured!.scores!.target.tier);
  });

  it("an account with no recent posts fails cleanly, with no model-written score", async () => {
    mocks.fetchAccounts.mockImplementation(async (handles: string[]) => {
      const m = accounts(handles);
      m.set("kamino", makeData("Kamino", [], { repliesFetched: true }));
      return m;
    });
    const { id } = await startAudit(params, repo);
    await runPipeline(id, repo);
    const a = (await repo.getAuditById(id))!;
    expect(a.status).toBe("failed");
    expect(a.stageError).toContain("no original posts from @Kamino");
    expect(mocks.grokJson.mock.calls.some((c) => c[0].schemaName === "analysis")).toBe(false);
  });

  it("a handle that returns nothing at all is reported as not found", async () => {
    mocks.fetchAccounts.mockImplementation(async (handles: string[]) => {
      const m = accounts(handles);
      m.set("orca_so", { ...makeData("orca_so"), profile: { handle: "orca_so", displayName: null, bio: null, followers: null, avatarUrl: null } });
      return m;
    });
    const { id } = await startAudit(params, repo);
    await runPipeline(id, repo);
    const a = (await repo.getAuditById(id))!;
    expect(a.status).toBe("failed");
    expect(a.stageError).toContain("couldn't find any posts from @orca_so");
  });

  it("counts a competitor that is a curated peer in the benchmark", async () => {
    for (const h of ["orca_so", "peer_a", "peer_b"]) {
      await repo.upsertTrackedAccount({ handle: h, displayName: h, chain: "solana", category: "lending-credit", curated: true, active: true, source: "seed", addedAt: new Date() });
      await repo.saveSnapshot(h, "peer-refresh", accounts([h]).get(h)!, (await import("@/lib/metrics/account")).computeAccountMetrics(accounts([h]).get(h)!, new Date()));
    }
    const { id } = await startAudit(params, repo);
    await runPipeline(id, repo);
    const r = (await repo.getAuditById(id))!.report as import("./schema").AuditV2Report;
    expect(r.measured?.benchmark.basis).toBe("peers");
    expect(r.measured?.benchmark.handles).toContain("orca_so");
  });
});
