import { describe, expect, it, vi } from "vitest";
import { makePeer } from "@/test/fixtures";
import { MemoryRepo } from "@/test/memoryRepo";
import { refreshDefiLlama } from "./refresh";

vi.mock("@/lib/intelligence", async (orig) => ({
  ...(await orig<typeof import("@/lib/intelligence")>()),
  allPeers: [makePeer({ defillamaId: "6600" })],
}));

const raw = {
  protocols: [
    { id: "10", parentId: null, name: "Acme Lend", slug: "acme-lend", category: "Lending", twitter: "Acme", url: "https://acme.fi", tvl: 5_000_000, chainTvls: { Solana: 5_000_000 }, parentProtocol: "parent#acme" },
    { id: "20", parentId: null, name: "Wallet", slug: "wallet", category: "Wallets", twitter: "w", url: "", tvl: 9_000_000, chainTvls: {} },
    // A curated id (see the mocked peer list), kept on its own even as a child.
    { id: "6600", parentId: null, name: "Jupiter Lend", slug: "jupiter-lend", category: "Lending", twitter: "JupiterExchange", url: "", tvl: 7_000_000, chainTvls: { Solana: 7_000_000 }, parentProtocol: "parent#jupiter" },
  ],
  parents: [{ id: "parent#acme", parentId: null, name: "Acme", twitter: "Acme", url: "https://acme.fi" }],
};

describe("refreshDefiLlama", () => {
  const filler = Array.from({ length: 600 }, (_, i) => ({ id: `f${i}`, name: `Filler ${i}`, slug: `f${i}`, category: "Dexs", twitter: null, url: "", tvl: 200_000, chainTvls: { Base: 200_000 } }));

  it("stores the aggregated snapshot", async () => {
    const repo = new MemoryRepo();
    const fetcher = vi.fn().mockResolvedValue({ ...raw, protocols: [...raw.protocols, ...filler] });
    const r = await refreshDefiLlama(repo, new Date("2026-12-22T06:00:00Z"), fetcher);
    expect(r).toEqual({ status: "updated", projects: 603 });
    expect(repo.llama.projects.map((p) => p.id).filter((id) => !id.startsWith("f")).sort()).toEqual(["6600", "parent#acme", "parent#jupiter"]);
    expect(repo.llama.fetchedAt?.toISOString()).toBe("2026-12-22T06:00:00.000Z");
  });

  it("skips when the snapshot is under 6 days old", async () => {
    const repo = new MemoryRepo();
    repo.llama.fetchedAt = new Date("2026-12-20T06:00:00Z");
    const fetcher = vi.fn();
    expect(await refreshDefiLlama(repo, new Date("2026-12-22T06:00:00Z"), fetcher)).toEqual({ status: "fresh" });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("keeps the old snapshot when the fetch fails or looks empty", async () => {
    const repo = new MemoryRepo();
    await repo.replaceDefiLlamaProjects([{ id: "x", parentId: null, name: "X", slug: "x", twitter: null, url: null, llamaCategory: "Dexs", category: "dex", chain: "base", tvl: 1 }], new Date(0));
    expect(await refreshDefiLlama(repo, new Date(), vi.fn().mockRejectedValue(new Error("timeout")))).toEqual({ status: "failed", error: "timeout" });
    expect(await refreshDefiLlama(repo, new Date(), vi.fn().mockResolvedValue({ protocols: [], parents: [] }))).toMatchObject({ status: "failed" });
    expect(await refreshDefiLlama(repo, new Date(), vi.fn().mockResolvedValue(raw))).toMatchObject({ status: "failed" }); // only 3 projects: degraded
    expect(repo.llama.projects.map((p) => p.id)).toEqual(["x"]);
  });

  it("never throws, even when the database fails", async () => {
    const repo = new MemoryRepo();
    repo.defiLlamaFetchedAt = vi.fn().mockRejectedValue(new Error("db down"));
    expect(await refreshDefiLlama(repo, new Date(), vi.fn())).toEqual({ status: "failed", error: "db down" });
  });
});
