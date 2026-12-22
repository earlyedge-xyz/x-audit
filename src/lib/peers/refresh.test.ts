import { beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRepo } from "@/test/memoryRepo";
import { makeData, makePost } from "@/test/fixtures";
import type { AccountData } from "@/lib/metrics/types";

const { fetchAccounts } = vi.hoisted(() => ({ fetchAccounts: vi.fn() }));
vi.mock("@/lib/apify/client", async (orig) => ({ ...(await orig<typeof import("@/lib/apify/client")>()), fetchAccounts }));
const { refreshPeers } = await import("./refresh");

beforeEach(() => {
  fetchAccounts.mockReset();
});

describe("refreshPeers", () => {
  it("seeds, snapshots live accounts and deactivates empty ones", async () => {
    const repo = new MemoryRepo();
    fetchAccounts.mockImplementation(async (handles: string[]) => {
      const m = new Map<string, AccountData>();
      for (const h of handles) {
        const k = h.toLowerCase();
        m.set(k, k === "save_finance" ? { ...makeData(h), profile: { handle: h, displayName: null, bio: null, followers: null, avatarUrl: null }, posts: [], repostCount: null } : makeData(h, [makePost(`${k.length}1`, 100, new Date().toISOString())]));
      }
      return m;
    });
    const r = await refreshPeers(repo);
    expect(r.seeded).toBeGreaterThan(80);
    expect(r.deactivated).toEqual(["save_finance"]);
    expect(r.refreshed).toBe(r.seeded - 1);
    expect(repo.tracked.get("save_finance")!.active).toBe(false);
    expect(fetchAccounts.mock.calls[0][1]).toMatchObject({ purpose: "peer-refresh", postsPerAccount: 30, repliesPerAccount: 0 });
  });

  it("treats a batch where every account came back empty as an Apify failure, not 25 dead accounts", async () => {
    const repo = new MemoryRepo();
    fetchAccounts.mockImplementation(async (handles: string[]) => {
      const m = new Map<string, AccountData>();
      for (const h of handles) m.set(h.toLowerCase(), { ...makeData(h), profile: { handle: h, displayName: null, bio: null, followers: null, avatarUrl: null }, posts: [], repostCount: null });
      return m;
    });
    const r = await refreshPeers(repo);
    expect(r.deactivated).toEqual([]);
    expect(r.refreshed).toBe(0);
    expect(r.skipped).toBe("apify");
    expect(repo.snapshots.length).toBe(0);
    expect([...repo.tracked.values()].every((a) => a.active)).toBe(true);
  });

  it("does not deactivate healthy peers when Apify fails mid-way", async () => {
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

  it("stops when the budget is used up", async () => {
    const repo = new MemoryRepo();
    await repo.recordApifyUsage({ month: new Date().toISOString().slice(0, 7), purpose: "audit", rows: 1, costUsd: 4.9 });
    const r = await refreshPeers(repo);
    expect(r.skipped).toBe("budget");
    expect(fetchAccounts).not.toHaveBeenCalled();
  });
});
