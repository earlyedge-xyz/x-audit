import { describe, expect, it, vi } from "vitest";
import { makePeer } from "@/test/fixtures";
import { curatedDefiLlamaId, namesAgree, pickByHandle } from "./match";
import type { DefiLlamaProject } from "./aggregate";

vi.mock("@/lib/intelligence", async (orig) => ({
  ...(await orig<typeof import("@/lib/intelligence")>()),
  allPeers: [makePeer({ handle: "Linked_Fi", defillamaId: "parent#linked" }), makePeer({ handle: "no_project", defillamaId: null })],
}));

const project = (o: Partial<DefiLlamaProject>): DefiLlamaProject => ({
  id: "1", parentId: null, name: "X", slug: "x", twitter: null, url: null, llamaCategory: "Lending", category: "lending-credit", chain: "solana", tvl: 1_000_000, ...o,
});

describe("namesAgree", () => {
  it("matches the project name against the handle or display name", () => {
    expect(namesAgree("Orca", "orca_so", "Orca")).toBe(true);
    expect(namesAgree("Jupiter", "JupiterExchange", null)).toBe(true);
    expect(namesAgree("Compound Finance", "compoundfinance", "Compound")).toBe(true);
    expect(namesAgree("ether.fi", "ether_fi", "ether.fi")).toBe(true);
    expect(namesAgree("Fluid", "0xfluid", null)).toBe(true);
  });
  it("rejects different names and too-short cores", () => {
    expect(namesAgree("Helius Staked SOL", "heliuslabs", "Helius")).toBe(false);
    expect(namesAgree("Circle Bitcoin", "circle", "Circle")).toBe(false);
    expect(namesAgree("Ox", "ox_fi", "Ox")).toBe(false);
    expect(namesAgree("Ondo", "condorfi", "Condor")).toBe(false);
    expect(namesAgree("Aero", "aeroxyz", null)).toBe(true);
  });
});

describe("curatedDefiLlamaId", () => {
  it("uses the checked id from the peer list, case-insensitively", () => {
    expect(curatedDefiLlamaId("LINKED_FI")).toEqual({ inSeed: true, id: "parent#linked" });
  });
  it("says when a seed account has no DefiLlama project, and when the handle isn't in the seed", () => {
    expect(curatedDefiLlamaId("no_project")).toEqual({ inSeed: true, id: null });
    expect(curatedDefiLlamaId("someone_new")).toEqual({ inSeed: false, id: null });
  });
});

describe("pickByHandle", () => {
  it("needs an exact handle match, agreeing names, a DeFi category and enough TVL; picks the biggest", () => {
    const list = [
      project({ id: "a", parentId: null, name: "Acme", twitter: "acme_fi", tvl: 5_000_000 }),
      project({ id: "b", parentId: null, name: "Acme V2", twitter: "acme_fi", tvl: 9_000_000 }),
      project({ id: "c", parentId: null, name: "Other", twitter: "acme_fi", tvl: 99_000_000 }),
      project({ id: "d", parentId: null, name: "Acme Wallet", twitter: "acme_fi", tvl: 50_000_000, category: null }),
      project({ id: "e", parentId: null, name: "Acme Tiny", twitter: "acme_fi", tvl: 50 }),
    ];
    expect(pickByHandle(list, "Acme_Fi", "Acme")?.id).toBe("b");
    expect(pickByHandle(list, "nobody", "Acme")).toBeNull();
  });
  it("never hands out a project the peer list assigns to another account", () => {
    // DefiLlama lists it under "0xlinked"; the peer list links it to @Linked_Fi.
    const linked = project({ id: "parent#linked", name: "Linked", twitter: "0xlinked" });
    expect(pickByHandle([linked], "0xlinked", "Linked")).toBeNull();
    expect(pickByHandle([{ ...linked, id: "parent#other" }], "0xlinked", "Linked")).not.toBeNull();
  });
});
