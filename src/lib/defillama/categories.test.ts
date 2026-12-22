import { describe, expect, it } from "vitest";
import { chainOf, ourCategory } from "./categories";

describe("ourCategory", () => {
  it("maps DeFi categories and drops the rest", () => {
    expect(ourCategory("Lending")).toBe("lending-credit");
    expect(ourCategory("Dexs")).toBe("dex");
    expect(ourCategory("Derivatives")).toBe("perps");
    expect(ourCategory("Liquid Restaking")).toBe("lst-restaking");
    expect(ourCategory("CDP")).toBe("stablecoin");
    expect(ourCategory("Yield Aggregator")).toBe("yield");
    expect(ourCategory("RWA")).toBe("rwa");
    expect(ourCategory("Wallets")).toBeNull();
    expect(ourCategory("Chain")).toBeNull();
    expect(ourCategory(undefined)).toBeNull();
  });
});

describe("chainOf", () => {
  it("picks the chain holding most TVL, ignoring borrowed/staking keys", () => {
    expect(chainOf({ Solana: 900, Eclipse: 10, borrowed: 5000, "Solana-borrowed": 4000, staking: 3000 })).toBe("solana");
    expect(chainOf({ BSC: 80, Ethereum: 20 })).toBe("bnb");
  });
  it("calls it multichain when no chain has 60%", () => {
    expect(chainOf({ Ethereum: 50, Base: 30, Arbitrum: 20 })).toBe("multichain");
  });
  it("falls back to other for unknown or empty", () => {
    expect(chainOf({ Aptos: 100 })).toBe("other");
    expect(chainOf({})).toBe("other");
  });
});
