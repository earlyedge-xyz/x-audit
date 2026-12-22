import type { Category, Chain } from "@/lib/peers/taxonomy";

/** DefiLlama category → ours. Only DeFi categories, where TVL means something; anything else → null. */
const CATEGORY: Record<string, Category> = {
  Lending: "lending-credit",
  "Uncollateralized Lending": "lending-credit",
  "NFT Lending": "lending-credit",
  "Collateral Markets": "lending-credit",
  "Secondary Debt Markets": "lending-credit",
  Dexs: "dex",
  "DEX Aggregator": "dex",
  Derivatives: "perps",
  Options: "perps",
  "Perps Aggregator": "perps",
  Synthetics: "perps",
  RWA: "rwa",
  "Liquid Staking": "lst-restaking",
  "Liquid Restaking": "lst-restaking",
  Restaking: "lst-restaking",
  "Staking Pool": "lst-restaking",
  "Restaked BTC": "lst-restaking",
  "Stablecoin Issuer": "stablecoin",
  "Algo-Stables": "stablecoin",
  "Dual-Token Stablecoin": "stablecoin",
  "Partially Algorithmic Stablecoin": "stablecoin",
  CDP: "stablecoin",
  Yield: "yield",
  "Yield Aggregator": "yield",
  Farm: "yield",
  "Leveraged Farming": "yield",
  "Onchain Capital Allocator": "yield",
  "Liquidity Manager": "yield",
  "Risk Curators": "yield",
  "Basis Trading": "yield",
  Indexes: "yield",
  "Options Vault": "yield",
};

export function ourCategory(llama: string | null | undefined): Category | null {
  return (llama && CATEGORY[llama]) || null;
}

const CHAIN: Record<string, Chain> = { Solana: "solana", Ethereum: "ethereum", Base: "base", Arbitrum: "arbitrum", BSC: "bnb", Binance: "bnb", Sui: "sui" };
/** chainTvls keys that aren't chains (DefiLlama also adds "<Chain>-borrowed" etc.). */
const NOT_CHAINS = new Set(["borrowed", "staking", "pool2", "vesting", "treasury", "offers", "doublecounted", "liquidstaking", "dcAndLsOverlap"]);

/** Keep only real chain entries. */
export function chainTvls(raw: Record<string, number> | null | undefined): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(raw ?? {})) {
    if (k.includes("-") || NOT_CHAINS.has(k) || typeof v !== "number" || !(v > 0)) continue;
    out[k] = v;
  }
  return out;
}

/** The chain with ≥60% of TVL (mapped to ours), "multichain" if none, "other" if unknown. */
export function chainOf(raw: Record<string, number>): Chain {
  const tvls = Object.entries(chainTvls(raw));
  const total = tvls.reduce((s, [, v]) => s + v, 0);
  if (!total) return "other";
  const [top, v] = tvls.sort((a, b) => b[1] - a[1])[0];
  if (v / total < 0.6) return "multichain";
  return CHAIN[top] ?? "other";
}
