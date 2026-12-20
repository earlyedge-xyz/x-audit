import { afterEach, describe, expect, it, vi } from "vitest";
import { MemoryRepo } from "@/test/memoryRepo";
import { makeData, makeMetrics } from "@/test/fixtures";
import type { TrackedAccount } from "@/lib/repositories/types";
import { selectPeers } from "./group";
import { classifyAccount } from "./classify";

const acct = (handle: string, chain: string, over: Partial<TrackedAccount> = {}): TrackedAccount => ({
  handle, displayName: handle, chain, category: "lending-credit", curated: true, active: true, source: "seed", addedAt: new Date(), ...over,
});

async function repoWithPeers() {
  const repo = new MemoryRepo();
  for (const a of [acct("sol1", "solana"), acct("sol2", "solana"), acct("eth1", "ethereum"), acct("eth2", "ethereum"), acct("eth3", "ethereum"), acct("uncur", "solana", { curated: false }), acct("dead", "solana", { active: false }), acct("stale", "solana"), acct("dex1", "solana", { category: "dex" })]) {
    await repo.upsertTrackedAccount(a);
    if (a.handle !== "stale") await repo.saveSnapshot(a.handle, "peer-refresh", makeData(a.handle), makeMetrics());
  }
  return repo;
}

afterEach(() => vi.useRealTimers());

describe("selectPeers", () => {
  it("widens to the category on any chain with fewer than 3 chain peers", async () => {
    const repo = await repoWithPeers();
    const r = await selectPeers(repo, { chain: "solana", category: "lending-credit" }, []);
    expect(r.scope).toBe("category");
    expect(r.peers.map((p) => p.handle).sort()).toEqual(["eth1", "eth2", "eth3", "sol1", "sol2"]);
    expect(r.peers.every((p) => p.curated)).toBe(true);
  });

  it("keeps chain+category scope with 3+ peers and excludes the audited handles", async () => {
    const repo = await repoWithPeers();
    const r = await selectPeers(repo, { chain: "ethereum", category: "lending-credit" }, ["ETH1"]);
    expect(r.scope).toBe("category");
    const r2 = await selectPeers(repo, { chain: "ethereum", category: "lending-credit" }, []);
    expect(r2.scope).toBe("chain+category");
    expect(r2.peers.map((p) => p.handle)).toEqual(["eth1", "eth2", "eth3"]);
  });

  it("excludes snapshots older than 8 days", async () => {
    const repo = await repoWithPeers();
    repo.snapshots.find((s) => s.handle === "sol1")!.fetchedAt = new Date(Date.now() - 9 * 86_400_000);
    const r = await selectPeers(repo, { chain: "solana", category: "lending-credit" }, []);
    expect(r.peers.map((p) => p.handle)).not.toContain("sol1");
  });
});

describe("classifyAccount", () => {
  it("uses the tracked tags when the handle is on the list", async () => {
    const repo = await repoWithPeers();
    expect(await classifyAccount(makeData("DEX1"), repo)).toEqual({ chain: "solana", category: "dex", source: "tracked" });
  });

  it("falls back to other/other when the model is unavailable", async () => {
    const repo = new MemoryRepo();
    delete process.env.XAI_API_KEY;
    expect(await classifyAccount(makeData("newproj"), repo)).toEqual({ chain: "other", category: "other", source: "model" });
  });

  it("accepts a valid model answer and rejects an invalid one", async () => {
    const repo = new MemoryRepo();
    process.env.XAI_API_KEY = "k";
    const answer = (json: unknown) => vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ output_text: JSON.stringify(json) }), { status: 200 }));
    answer({ chain: "sui", category: "dex" });
    expect(await classifyAccount(makeData("newproj"), repo)).toEqual({ chain: "sui", category: "dex", source: "model" });
    answer({ chain: "mars", category: "dex" });
    expect(await classifyAccount(makeData("newproj"), repo)).toEqual({ chain: "other", category: "other", source: "model" });
    vi.unstubAllGlobals();
    delete process.env.XAI_API_KEY;
  });
});
