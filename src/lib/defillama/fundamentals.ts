import type { Fundamentals } from "@/lib/audit/v2/schema";
import type { DefiLlamaProject } from "./aggregate";
import { MIN_TVL_USD } from "./match";

type Entry = { handle: string; medianViews: number | null; project: DefiLlamaProject | null };
const MIN_PEERS = 3;

const usable = (e: Entry): e is Entry & { medianViews: number; project: DefiLlamaProject } =>
  e.medianViews != null && e.project != null && e.project.tvl >= MIN_TVL_USD;

/** Where the target ranks by DefiLlama TVL vs by median X views, among peers DefiLlama tracks. */
export function computeFundamentals(target: Entry & { matchedBy: Fundamentals["matchedBy"] }, peers: Entry[], fetchedAt: Date): Fundamentals | null {
  if (!usable(target)) return null;
  // Each project once, and never a child alongside its parent (its TVL is inside the parent's).
  const ids = new Set<string>();
  const parents = new Set<string>();
  const fresh = (p: DefiLlamaProject) => !ids.has(p.id) && !parents.has(p.id) && !(p.parentId && ids.has(p.parentId));
  const add = (p: DefiLlamaProject) => {
    ids.add(p.id);
    if (p.parentId) parents.add(p.parentId);
  };
  add(target.project);
  const others = peers
    .filter(usable)
    .filter((p) => p.handle.toLowerCase() !== target.handle.toLowerCase() && fresh(p.project) && (add(p.project), true));
  if (others.length < MIN_PEERS) return null;
  const of = others.length + 1;
  return {
    source: "defillama",
    fetchedAt: fetchedAt.toISOString(),
    matchedBy: target.matchedBy,
    project: { name: target.project.name, slug: target.project.slug },
    tvl: target.project.tvl,
    tvlRank: { rank: 1 + others.filter((p) => p.project.tvl > target.project.tvl).length, of },
    viewsRank: { rank: 1 + others.filter((p) => p.medianViews > target.medianViews).length, of },
    rows: [target, ...others]
      .map((e) => ({ handle: e.handle, project: e.project.name, slug: e.project.slug, tvl: e.project.tvl, medianViews: e.medianViews, you: e === target }))
      .sort((a, b) => b.tvl - a.tvl),
  };
}
