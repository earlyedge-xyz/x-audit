import { describe, expect, it } from "vitest";
import { aggregateProjects, type RawParent, type RawProtocol } from "./aggregate";

// Made-up fixtures in DefiLlama's shape (no real DefiLlama data in the repo).
const protocols: RawProtocol[] = [
  { id: "10", name: "Acme Lend", slug: "acme-lend", category: "Lending", twitter: "AcmeLend", url: "https://acme.fi", tvl: 800, chainTvls: { Solana: 800, borrowed: 500 }, parentProtocol: "parent#acme" },
  { id: "11", name: "Acme Liquidity", slug: "acme-liquidity", category: "Liquidity Manager", twitter: "AcmeLend", url: "https://acme.fi", tvl: 200, chainTvls: { Solana: 200 }, parentProtocol: "parent#acme" },
  { id: "20", name: "Solo Swap", slug: "solo-swap", category: "Dexs", twitter: "soloswap", url: "https://solo.xyz", tvl: 300_000, chainTvls: { Ethereum: 300_000 } },
  { id: "30", name: "Wallet Thing", slug: "wallet-thing", category: "Wallets", twitter: "wt", url: "", tvl: 9_000_000, chainTvls: {} },
  { id: "40", name: "Tiny", slug: "tiny", category: "Dexs", twitter: "tiny", url: "", tvl: 5, chainTvls: { Base: 5 } },
];
const parents: RawParent[] = [{ id: "parent#acme", name: "Acme", twitter: "Acme", url: "https://acme.fi" }];

describe("aggregateProjects", () => {
  const out = aggregateProjects(protocols, parents, { minTvl: 100, keepIds: new Set(["11", "40"]) });
  const byId = new Map(out.map((p) => [p.id, p]));

  it("rolls children up to their parent: summed TVL, biggest child's category, parent name and handle", () => {
    expect(byId.get("parent#acme")).toMatchObject({
      name: "Acme",
      slug: "acme",
      twitter: "acme",
      llamaCategory: "Lending",
      category: "lending-credit",
      chain: "solana",
      tvl: 1000,
    });
  });

  it("keeps standalone DeFi protocols above the TVL floor", () => {
    expect(byId.get("20")).toMatchObject({ name: "Solo Swap", slug: "solo-swap", twitter: "soloswap", category: "dex", chain: "ethereum", tvl: 300_000 });
  });

  it("drops non-DeFi categories and tiny projects unless an id is curated", () => {
    expect(byId.has("30")).toBe(false);
    expect(byId.get("40")).toMatchObject({ tvl: 5 }); // curated: kept even though tiny
    expect(byId.get("11")).toMatchObject({ name: "Acme Liquidity", tvl: 200, category: "yield", parentId: "parent#acme" }); // curated child kept on its own
    expect(byId.get("parent#acme")?.parentId).toBeNull();
  });
});
