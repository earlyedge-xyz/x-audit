import type { Category, Chain } from "@/lib/peers/taxonomy";
import { chainOf, chainTvls, ourCategory } from "./categories";

/** Fields we read from api.llama.fi/protocols. */
export interface RawProtocol {
  id: string;
  name: string;
  slug: string;
  category?: string | null;
  twitter?: string | null;
  url?: string | null;
  tvl?: number | null;
  chainTvls?: Record<string, number> | null;
  parentProtocol?: string | null;
}
/** Fields we read from api.llama.fi/lite/protocols2 → parentProtocols. */
export interface RawParent {
  id: string;
  name: string;
  twitter?: string | null;
  url?: string | null;
}

/** One DefiLlama project as we store it: a parent with its children rolled up, or a standalone protocol. */
export interface DefiLlamaProject {
  /** DefiLlama id: "parent#slug" or the protocol's numeric id. */
  id: string;
  /** For a curated child kept on its own: its parent's id (so the two are never both counted). */
  parentId: string | null;
  name: string;
  /** For the link: https://defillama.com/protocol/<slug> */
  slug: string;
  /** Lowercase X handle as DefiLlama lists it (can be stale; never trusted alone). */
  twitter: string | null;
  url: string | null;
  llamaCategory: string | null;
  category: Category | null;
  chain: Chain;
  tvl: number;
}

const lc = (s: string | null | undefined) => (s ? s.replace(/^@/, "").toLowerCase() : null);

function build(id: string, parentId: string | null, name: string, slug: string, twitter: string | null | undefined, url: string | null | undefined, members: RawProtocol[]): DefiLlamaProject {
  const tvl = members.reduce((s, m) => s + (m.tvl ?? 0), 0);
  const perChain: Record<string, number> = {};
  for (const m of members) for (const [c, v] of Object.entries(chainTvls(m.chainTvls))) perChain[c] = (perChain[c] ?? 0) + v;
  const biggest = [...members].sort((a, b) => (b.tvl ?? 0) - (a.tvl ?? 0))[0];
  const llamaCategory = biggest?.category ?? null;
  return { id, parentId, name, slug, twitter: lc(twitter), url: url || null, llamaCategory, category: ourCategory(llamaCategory), chain: chainOf(perChain), tvl };
}

/**
 * Projects worth storing: DeFi categories with TVL ≥ minTvl, plus any id in keepIds
 * (curated mappings, kept whatever their size or level).
 */
export function aggregateProjects(protocols: RawProtocol[], parents: RawParent[], o: { minTvl: number; keepIds: Set<string> }): DefiLlamaProject[] {
  const parentById = new Map(parents.map((p) => [p.id, p]));
  const groups = new Map<string, RawProtocol[]>();
  for (const p of protocols) {
    const key = p.parentProtocol ?? p.id;
    groups.set(key, [...(groups.get(key) ?? []), p]);
  }
  const out: DefiLlamaProject[] = [];
  for (const [key, members] of groups) {
    const parent = parentById.get(key);
    const project = parent
      ? build(key, null, parent.name, key.replace(/^parent#/, ""), parent.twitter ?? members[0]?.twitter, parent.url ?? members[0]?.url, members)
      : build(key, null, members[0].name, members[0].slug, members[0].twitter, members[0].url, members);
    if (o.keepIds.has(key) || (project.category && project.tvl >= o.minTvl)) out.push(project);
  }
  // Curated children are also kept as projects of their own (e.g. one product of a bigger parent).
  for (const p of protocols) {
    if (p.parentProtocol && o.keepIds.has(p.id)) out.push(build(p.id, p.parentProtocol, p.name, p.slug, p.twitter, p.url, [p]));
  }
  return out;
}
