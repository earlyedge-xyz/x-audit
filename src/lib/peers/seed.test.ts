import { describe, expect, it } from "vitest";
import { MemoryRepo } from "@/test/memoryRepo";
import { allPeers as seed } from "@/lib/intelligence";
import { ensureSeeded } from "./seed";

describe("peer seed list", () => {
  it("still holds the full original list", () => {
    expect(seed.length).toBeGreaterThanOrEqual(80);
  });

  it("ensureSeeded inserts once and never overrides edits", async () => {
    const repo = new MemoryRepo();
    expect(await ensureSeeded(repo)).toBe(seed.length);
    await repo.setTrackedActive([seed[0].handle], false);
    expect(await ensureSeeded(repo)).toBe(0);
    expect(repo.tracked.get(seed[0].handle.toLowerCase())).toMatchObject({ active: false, curated: true, source: "seed" });
  });

  it("follows chain/category edits in the file without reactivating anyone", async () => {
    const repo = new MemoryRepo();
    const peer = { ...seed[0], handle: "peer_a", chain: "solana" as const, category: "dex" as const };
    await ensureSeeded(repo, [peer]);
    await repo.setTrackedActive(["peer_a"], false);
    expect(await ensureSeeded(repo, [{ ...peer, chain: "base", category: "perps" }])).toBe(0);
    expect(repo.tracked.get("peer_a")).toMatchObject({ chain: "base", category: "perps", active: false, curated: true });
  });

  it("promotes a model-suggested account once it's on the list", async () => {
    const repo = new MemoryRepo();
    await repo.upsertTrackedAccount({ handle: "peer_a", displayName: "A", chain: "other", category: "other", curated: false, active: false, source: "discovered", addedAt: new Date(0) });
    expect(await ensureSeeded(repo, [{ ...seed[0], handle: "Peer_A" }])).toBe(1);
    expect(repo.tracked.get("peer_a")).toMatchObject({ curated: true, active: true, source: "seed", category: seed[0].category });
  });

  it("retires peers dropped from the file, keeps SQL-approved ones, and brings back re-added peers", async () => {
    const repo = new MemoryRepo();
    const [a, b] = [{ ...seed[0], handle: "peer_a" }, { ...seed[0], handle: "peer_b" }];
    await ensureSeeded(repo, [a, b]);
    await repo.upsertTrackedAccount({ handle: "approved", displayName: null, chain: "base", category: "dex", curated: true, active: true, source: "discovered", addedAt: new Date() });
    await ensureSeeded(repo, [a]);
    expect(repo.tracked.get("peer_b")).toMatchObject({ curated: false, active: false });
    expect(repo.tracked.get("approved")).toMatchObject({ curated: true, active: true });
    expect(await ensureSeeded(repo, [a, b])).toBe(1);
    expect(repo.tracked.get("peer_b")).toMatchObject({ curated: true, active: true });
  });

  it("retires nobody when cohorts.json couldn't be loaded", async () => {
    const repo = new MemoryRepo();
    await ensureSeeded(repo, [{ ...seed[0], handle: "peer_a" }]);
    await ensureSeeded(repo, []);
    expect(repo.tracked.get("peer_a")).toMatchObject({ curated: true, active: true });
  });
});
