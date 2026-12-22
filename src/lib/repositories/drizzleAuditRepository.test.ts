import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { makeData, makeMetrics } from "@/test/fixtures";
import type { AuditReport } from "@/lib/audit/schema";
import type { AuditRepository, StoredAudit } from "./types";

let repo: AuditRepository;

beforeAll(async () => {
  process.env.DATABASE_URL = `file:${path.join(mkdtempSync(path.join(tmpdir(), "xaudit-")), "test.db")}`;
  const { DrizzleAuditRepository } = await import("./drizzleAuditRepository");
  repo = new DrizzleAuditRepository();
});

function audit(id: string, over: Partial<StoredAudit> = {}): StoredAudit {
  const now = new Date();
  return {
    id, targetHandle: "kamino", competitorHandle: "orca_so", overallScore: 0, grade: "", metricsMode: "exact", provider: "v2",
    report: { schemaVersion: 2 } as unknown as AuditReport, createdAt: now, status: "fetching", stageError: null, updatedAt: now, pipeline: "v2", ...over,
  };
}

describe("DrizzleAuditRepository v2", () => {
  it("findRecentAudit ignores rows that are not complete", async () => {
    await repo.createAudit(audit("inflight1"));
    expect(await repo.findRecentAudit("kamino", "orca_so", new Date(0), "v2")).toBeNull();
    await repo.updateAudit("inflight1", { status: "complete", overallScore: 74, grade: "B" });
    const found = await repo.findRecentAudit("kamino", "orca_so", new Date(0), "v2");
    expect(found).toMatchObject({ id: "inflight1", status: "complete", overallScore: 74, grade: "B" });
  });

  it("updateAudit bumps updatedAt and stores stage errors", async () => {
    await repo.createAudit(audit("upd1", { updatedAt: new Date(1000) }));
    await repo.updateAudit("upd1", { status: "failed", stageError: "boom" });
    const a = await repo.getAuditById("upd1");
    expect(a?.status).toBe("failed");
    expect(a?.stageError).toBe("boom");
    expect(a!.updatedAt.getTime()).toBeGreaterThan(1000);
  });

  it("findInFlightAudit returns running rows for the pair", async () => {
    await repo.createAudit(audit("fly1", { targetHandle: "a1", competitorHandle: "b1", status: "analyzing" }));
    expect((await repo.findInFlightAudit("a1", "b1", new Date(Date.now() - 60_000), "v2"))?.id).toBe("fly1");
    expect(await repo.findInFlightAudit("a1", "b1", new Date(Date.now() + 60_000), "v2")).toBeNull();
    await repo.updateAudit("fly1", { status: "complete" });
    expect(await repo.findInFlightAudit("a1", "b1", new Date(0), "v2")).toBeNull();
  });

  it("snapshots: case-insensitive", async () => {
    await repo.saveSnapshot("Kamino", "audit", makeData("Kamino"), makeMetrics({ medianViews: 42 }));
    const s = await repo.latestSnapshot("kamino", 60_000);
    expect(s?.metrics.medianViews).toBe(42);
    expect(await repo.latestSnapshot("@KAMINO", 60_000)).not.toBeNull();
  });

  it("latestSnapshot respects max age and returns the newest", async () => {
    await repo.saveSnapshot("snap_age", "peer-refresh", makeData("snap_age"), makeMetrics({ medianViews: 1 }));
    await new Promise((r) => setTimeout(r, 5));
    await repo.saveSnapshot("snap_age", "audit", makeData("snap_age"), makeMetrics({ medianViews: 2 }));
    expect((await repo.latestSnapshot("snap_age", 60_000))?.metrics.medianViews).toBe(2);
    expect(await repo.latestSnapshot("snap_age", 0)).toBeNull();
  });

  it("tracked accounts upsert and filter", async () => {
    const base = { displayName: null, chain: "solana", category: "dex", curated: true, active: true, source: "seed" as const, addedAt: new Date() };
    await repo.upsertTrackedAccount({ ...base, handle: "Orca_so" });
    await repo.upsertTrackedAccount({ ...base, handle: "raydiumprotocol", curated: false });
    await repo.upsertTrackedAccount({ ...base, handle: "orca_so", displayName: "Orca" });
    const curated = await repo.listTrackedAccounts({ chain: "solana", category: "dex", curated: true, active: true });
    expect(curated.map((a) => a.handle)).toEqual(["orca_so"]);
    expect(curated[0].displayName).toBe("Orca");
    expect((await repo.listTrackedAccounts({ category: "dex" })).length).toBe(2);
    await repo.setTrackedActive(["ORCA_SO"], false);
    expect((await repo.listTrackedAccounts({ active: true, category: "dex" })).map((a) => a.handle)).toEqual(["raydiumprotocol"]);
  });

  it("apifySpend sums by purpose for the month", async () => {
    await repo.recordApifyUsage({ month: "2026-12", purpose: "audit", rows: 10, costUsd: 0.5 });
    await repo.recordApifyUsage({ month: "2026-12", purpose: "audit", rows: 10, costUsd: 0.25 });
    await repo.recordApifyUsage({ month: "2026-12", purpose: "peer-refresh", rows: 10, costUsd: 1 });
    await repo.recordApifyUsage({ month: "2026-11", purpose: "audit", rows: 10, costUsd: 9 });
    expect(await repo.apifySpend("2026-12")).toEqual({ audit: 0.75, "peer-refresh": 1, "peer-discovery": 0 });
  });
});

describe("DrizzleAuditRepository DefiLlama snapshot", () => {
  const p = (id: string, over = {}) => ({
    id, parentId: null, name: `P ${id}`, slug: id, twitter: "acme_fi", url: null, llamaCategory: "Lending", category: "lending-credit" as const, chain: "solana" as const, tvl: 1000, ...over,
  });

  it("starts empty, then replaces the whole snapshot and finds by id or handle", async () => {
    expect(await repo.defiLlamaFetchedAt()).toBeNull();
    await repo.replaceDefiLlamaProjects([p("a"), p("b", { twitter: "other" })], new Date(5000));
    await repo.replaceDefiLlamaProjects([p("a", { tvl: 2000 }), p("c", { twitter: null, category: null })], new Date(9000));
    expect((await repo.defiLlamaFetchedAt())?.getTime()).toBe(9000);
    expect((await repo.getDefiLlamaProjects(["a", "b", "c"])).map((x) => [x.id, x.tvl]).sort()).toEqual([["a", 2000], ["c", 1000]]);
    expect((await repo.findDefiLlamaByTwitter("@ACME_FI")).map((x) => x.id)).toEqual(["a"]);
    expect(await repo.getDefiLlamaProjects([])).toEqual([]);
    const [c] = await repo.getDefiLlamaProjects(["c"]);
    expect(c).toEqual(p("c", { twitter: null, category: null }));
  });

  it("stores thousands of rows", async () => {
    const many = Array.from({ length: 2500 }, (_, i) => p(`m${i}`));
    await repo.replaceDefiLlamaProjects(many, new Date(10_000));
    expect((await repo.getDefiLlamaProjects(["m0", "m2499"])).length).toBe(2);
  });

  it("listCompletedAudits returns complete rows in the window, newest first", async () => {
    const at = (min: number) => new Date(Date.UTC(2090, 0, 1, 0, min));
    await repo.createAudit(audit("sum1", { status: "complete", createdAt: at(1), overallScore: 60 }));
    await repo.createAudit(audit("sum2", { status: "complete", createdAt: at(2), overallScore: 80 }));
    await repo.createAudit(audit("sum3", { status: "failed", createdAt: at(3) }));
    await repo.createAudit(audit("sum0", { status: "complete", createdAt: at(0) }));
    expect(await repo.listCompletedAudits(at(1))).toEqual([
      { targetHandle: "kamino", competitorHandle: "orca_so", overallScore: 80, grade: "", provider: "v2", createdAt: at(2) },
      { targetHandle: "kamino", competitorHandle: "orca_so", overallScore: 60, grade: "", provider: "v2", createdAt: at(1) },
    ]);
  });
});
