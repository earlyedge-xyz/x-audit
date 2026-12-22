import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { allPeers } from "@/lib/intelligence";
import { NextRequest } from "next/server";
import { MemoryRepo } from "@/test/memoryRepo";
import type { StoredAudit } from "@/lib/repositories/types";

const state = vi.hoisted(() => ({ repo: null as unknown }));
vi.mock("@/lib/repositories", () => ({ getAuditRepository: () => state.repo }));
const { GET } = await import("./route");

const call = (auth?: string) => GET(new NextRequest("http://x/api/internal/audit-summary", { headers: auth ? { authorization: auth } : {} }));
const audit = (id: string, over: Partial<StoredAudit> = {}) =>
  ({ id, targetHandle: id, competitorHandle: allPeers[0].handle, overallScore: 70, grade: "Competitive", provider: "v2", status: "complete", createdAt: new Date(), ...over }) as StoredAudit;

beforeEach(async () => {
  const repo = new MemoryRepo();
  state.repo = repo;
  await repo.createAudit(audit("live"));
  await repo.createAudit(audit("sample", { provider: "mock-v2" }));
  await repo.createAudit(audit("running", { status: "fetching", overallScore: 0 }));
  await repo.createAudit(audit("old", { createdAt: new Date(Date.now() - 8 * 86_400_000) }));
  vi.stubEnv("INTERNAL_BENCHMARK_TOKEN", "tok");
  vi.stubEnv("MOCK_AUDIT", "");
});
afterEach(() => vi.unstubAllEnvs());

describe("GET /api/internal/audit-summary", () => {
  it("503 when the token isn't configured", async () => {
    vi.stubEnv("INTERNAL_BENCHMARK_TOKEN", "");
    expect((await call("Bearer ")).status).toBe(503);
  });
  it("401 on a missing or wrong token", async () => {
    expect((await call()).status).toBe(401);
    expect((await call("Bearer nope")).status).toBe(401);
    expect((await call("tok")).status).toBe(401);
  });
  it("returns completed live audits from the last 7 days", async () => {
    const res = await call("Bearer tok");
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(Object.keys(body).sort()).toEqual(["recentPairs", "scoreDistribution", "totalAudits", "unclassifiedHandles", "windowDays"]);
    expect(body.recentPairs.map((p: { targetHandle: string }) => p.targetHandle)).toEqual(["live"]);
    expect(body.unclassifiedHandles).toEqual(["live"]);
  });
});
