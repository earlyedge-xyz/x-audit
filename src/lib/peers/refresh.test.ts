import { beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRepo } from "@/test/memoryRepo";
import { makeData, makePeer, makePost } from "@/test/fixtures";
import type { AccountData } from "@/lib/metrics/types";

const { fetchAccounts } = vi.hoisted(() => ({ fetchAccounts: vi.fn() }));
vi.mock("@/lib/apify/client", async (orig) => ({ ...(await orig<typeof import("@/lib/apify/client")>()), fetchAccounts }));
// Made-up peers: enough for several batches.
vi.mock("@/lib/intelligence", async (orig) => ({
  ...(await orig<typeof import("@/lib/intelligence")>()),
  allPeers: Array.from({ length: 30 }, (_, i) => makePeer({ handle: `peer_${i}` })),
}));
const { refreshPeers, BATCH } = await import("./refresh");

const live = (h: string) => makeData(h, [makePost(`${h.length}1`, 100, new Date().toISOString())]);
const empty = (h: string): AccountData => ({ ...makeData(h), profile: { handle: h, displayName: null, bio: null, followers: null, avatarUrl: null }, posts: [], repostCount: null });
const respond = (fn: (h: string, batch: string[]) => AccountData) =>
  fetchAccounts.mockImplementation(async (handles: string[]) => new Map(handles.map((h) => [h.toLowerCase(), fn(h, handles)])));

beforeEach(() => {
  fetchAccounts.mockReset();
});

describe("refreshPeers", () => {
  it("seeds and snapshots every account in small batches", async () => {
    const repo = new MemoryRepo();
    respond(live);
    const r = await refreshPeers(repo);
    expect(r.seeded).toBe(30);
    expect(r.refreshed).toBe(r.seeded);
    expect(r.pending).toBe(0);
    expect(Math.max(...fetchAccounts.mock.calls.map((c) => c[0].length))).toBeLessThanOrEqual(BATCH);
    expect(fetchAccounts.mock.calls[0][1]).toMatchObject({ purpose: "peer-refresh", postsPerAccount: 30, repliesPerAccount: 0 });
  });

  it("skips accounts refreshed in the last 6 days", async () => {
    const repo = new MemoryRepo();
    respond(live);
    await refreshPeers(repo);
    fetchAccounts.mockClear();
    const r = await refreshPeers(repo);
    expect(fetchAccounts).not.toHaveBeenCalled();
    expect(r.refreshed).toBe(0);
  });

  it("refetches accounts whose recent snapshot is empty (from an older cut-off run)", async () => {
    const repo = new MemoryRepo();
    respond(live);
    await refreshPeers(repo);
    await repo.saveSnapshot("peer_12", "peer-refresh", empty("peer_12"), {} as never);
    fetchAccounts.mockClear();
    const r = await refreshPeers(repo);
    expect(fetchAccounts.mock.calls.flatMap((c) => c[0])).toEqual(["peer_12"]);
    expect(r.refreshed).toBe(1);
  });

  it("deactivates an account only when it also comes back empty on its own", async () => {
    const repo = new MemoryRepo();
    // In a batch, peer_3 and peer_12 come back empty (e.g. the run was cut off);
    // fetched alone, peer_12 is fine and peer_3 is really gone.
    respond((h, batch) => {
      const k = h.toLowerCase();
      if (k === "peer_3") return empty(h);
      if (k === "peer_12" && batch.length > 1) return empty(h);
      return live(h);
    });
    const r = await refreshPeers(repo);
    expect(r.deactivated).toEqual(["peer_3"]);
    expect(repo.tracked.get("peer_3")!.active).toBe(false);
    expect(repo.tracked.get("peer_12")!.active).toBe(true);
    expect(repo.snapshots.some((s) => s.handle === "peer_12" && s.data.posts.length)).toBe(true);
    expect(repo.snapshots.every((s) => s.data.posts.length > 0)).toBe(true);
  });

  it("treats a batch where every account came back empty as an Apify failure", async () => {
    const repo = new MemoryRepo();
    respond(empty);
    const r = await refreshPeers(repo);
    expect(r.deactivated).toEqual([]);
    expect(r.refreshed).toBe(0);
    expect(r.skipped).toBe("apify");
    expect(repo.snapshots.length).toBe(0);
    expect([...repo.tracked.values()].every((a) => a.active)).toBe(true);
  });

  it("keeps accounts active when many come back empty even alone", async () => {
    const repo = new MemoryRepo();
    const dead = new Set(["peer_3", "peer_12", "peer_5", "peer_20"]);
    respond((h) => (dead.has(h.toLowerCase()) ? empty(h) : live(h)));
    const r = await refreshPeers(repo);
    expect(r.deactivated).toEqual([]);
    expect(r.skipped).toBe("apify");
    expect([...repo.tracked.values()].every((a) => a.active)).toBe(true);
  });

  it("does not deactivate healthy peers when Apify fails", async () => {
    const repo = new MemoryRepo();
    const { ApifyUnavailableError } = await import("@/lib/apify/client");
    fetchAccounts.mockImplementation(async (handles: string[]) => {
      if (handles.length > 1) throw new Error("one bad handle in the batch");
      throw new ApifyUnavailableError("502");
    });
    const r = await refreshPeers(repo);
    expect(r.deactivated).toEqual([]);
    expect(r.skipped).toBe("apify");
    expect([...repo.tracked.values()].every((a) => a.active)).toBe(true);
  });

  it("deactivates an account Apify confirms is missing", async () => {
    const repo = new MemoryRepo();
    const { AccountNotFoundError } = await import("@/lib/apify/client");
    fetchAccounts.mockImplementation(async (handles: string[]) => {
      if (handles.some((h) => h.toLowerCase() === "peer_3")) {
        if (handles.length > 1) throw new AccountNotFoundError("peer_3", "not_found");
        throw new AccountNotFoundError("peer_3", "not_found");
      }
      return new Map(handles.map((h) => [h.toLowerCase(), live(h)]));
    });
    const r = await refreshPeers(repo);
    expect(r.deactivated).toEqual(["peer_3"]);
    expect(r.refreshed).toBe(r.seeded - 1);
  });

  it("stops starting batches when the time budget is used", async () => {
    const repo = new MemoryRepo();
    respond(live);
    const r = await refreshPeers(repo, new Date(), Date.now() - 10 * 60_000);
    expect(fetchAccounts).not.toHaveBeenCalled();
    expect(r.pending).toBe(r.seeded);
  });

  it("stops when the budget is used up", async () => {
    const repo = new MemoryRepo();
    await repo.recordApifyUsage({ month: new Date().toISOString().slice(0, 7), purpose: "audit", rows: 1, costUsd: 4.9 });
    const r = await refreshPeers(repo);
    expect(r.skipped).toBe("budget");
    expect(fetchAccounts).not.toHaveBeenCalled();
  });
});
