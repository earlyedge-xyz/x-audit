export const CHAINS = ["solana", "ethereum", "base", "arbitrum", "bnb", "sui", "multichain", "other"] as const;
export const CATEGORIES = [
  "lending-credit",
  "dex",
  "perps",
  "rwa",
  "lst-restaking",
  "stablecoin",
  "yield",
  "infra",
  "wallet",
  "nft-gaming",
  "other",
] as const;

export type Chain = (typeof CHAINS)[number];
export type Category = (typeof CATEGORIES)[number];

export const isChain = (v: unknown): v is Chain => (CHAINS as readonly unknown[]).includes(v);
export const isCategory = (v: unknown): v is Category => (CATEGORIES as readonly unknown[]).includes(v);

const CHAIN_LABEL: Record<Chain, string> = {
  solana: "Solana",
  ethereum: "Ethereum",
  base: "Base",
  arbitrum: "Arbitrum",
  bnb: "BNB Chain",
  sui: "Sui",
  multichain: "multichain",
  other: "",
};
const CATEGORY_LABEL: Record<Category, string> = {
  "lending-credit": "lending & credit",
  dex: "DEX",
  perps: "perps",
  rwa: "RWA",
  "lst-restaking": "staking & restaking",
  stablecoin: "stablecoin",
  yield: "yield",
  infra: "infrastructure",
  wallet: "wallet",
  "nft-gaming": "NFT & gaming",
  other: "crypto",
};

/** e.g. "Solana lending & credit projects", or "lending & credit projects" when widened to any chain. */
export function scopeLabel(c: { chain: string; category: string }, scope: "chain+category" | "category"): string {
  const cat = isCategory(c.category) ? CATEGORY_LABEL[c.category] : "crypto";
  const chain = scope === "chain+category" && isChain(c.chain) ? CHAIN_LABEL[c.chain] : "";
  return `${chain ? `${chain} ` : ""}${cat} projects`;
}
