import { allPeers } from "@/lib/intelligence";
import type { DefiLlamaProject } from "./aggregate";

/** Below this a TVL rank says nothing useful (and small entries are often stale). */
export const MIN_TVL_USD = 100_000;

const FILLER = new Set(["finance", "protocol", "labs", "exchange", "dex", "fi", "xyz", "hq", "io", "app", "network", "dao", "official", "so", "money", "markets", "market", "trade", "v1", "v2", "v3", "the"]);

/** "Compound Finance" → "compound"; "JupiterExchange" → "jupiter"; "ether.fi" → "ether". */
function core(s: string | null | undefined): string {
  if (!s) return "";
  const words = s
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .split(" ")
    .filter((w) => w && !FILLER.has(w));
  return words.join("");
}

/**
 * Whether a DefiLlama project name plausibly belongs to an X account: the project's name (minus
 * filler words) must be how the handle or display name begins. So "Helius Staked SOL" does not
 * match @heliuslabs, and "Ondo" does not match @condorfi. A leading "0x" on a handle is ignored.
 */
export function namesAgree(projectName: string, handle: string, displayName: string | null): boolean {
  const name = core(projectName);
  if (name.length < 3) return false;
  return [core(handle).replace(/^0x/, ""), core(displayName)].some((t) => t.startsWith(name));
}

/** Peers without a `defillamaId` key haven't been checked, so they're matched by handle like anyone else. */
const SEED = new Map(allPeers.flatMap((p) => (p.defillamaId === undefined ? [] : [[p.handle.toLowerCase(), p.defillamaId] as const])));

/** The checked DefiLlama id for a peer-list account. `inSeed` with id null means "checked: no DefiLlama project". */
export function curatedDefiLlamaId(handle: string): { inSeed: boolean; id: string | null } {
  const key = handle.replace(/^@/, "").toLowerCase();
  return SEED.has(key) ? { inSeed: true, id: SEED.get(key) ?? null } : { inSeed: false, id: null };
}

/** For accounts outside the peer list: exact handle match + agreeing names + DeFi + enough TVL. Biggest wins. */
export function pickByHandle(candidates: DefiLlamaProject[], handle: string, displayName: string | null): DefiLlamaProject | null {
  const h = handle.replace(/^@/, "").toLowerCase();
  // A project the peer list already links to another account is never handed out by handle:
  // DefiLlama's handle for it may be stale (e.g. Fluid is listed as "0xfluid"; our list has @Fluid_Protocol).
  const taken = curatedIds();
  const ok = candidates.filter((p) => !taken.has(p.id) && p.twitter === h && p.category && p.tvl >= MIN_TVL_USD && namesAgree(p.name, handle, displayName));
  return ok.sort((a, b) => b.tvl - a.tvl)[0] ?? null;
}

/** Every checked DefiLlama id in the peer list (kept in the snapshot whatever their size). */
export function curatedIds(): Set<string> {
  return new Set([...SEED.values()].filter((v): v is string => Boolean(v)));
}
