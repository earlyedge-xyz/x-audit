import type { Fundamentals } from "@/lib/audit/v2/schema";
import type { AuditRepository } from "@/lib/repositories/types";
import type { DefiLlamaProject } from "./aggregate";
import { computeFundamentals } from "./fundamentals";
import { curatedDefiLlamaId, pickByHandle } from "./match";

export type Resolved = { project: DefiLlamaProject; matchedBy: "peer-list" | "handle" };

/**
 * The DefiLlama project behind an X account, or null. Peer-list accounts use only their checked id
 * (null there means "checked: none"); other accounts need an exact handle match plus agreeing names.
 */
export async function resolveProject(handle: string, displayName: string | null, repo: AuditRepository): Promise<Resolved | null> {
  const curated = curatedDefiLlamaId(handle);
  if (curated.inSeed) {
    if (!curated.id) return null;
    const [project] = await repo.getDefiLlamaProjects([curated.id]);
    return project ? { project, matchedBy: "peer-list" } : null;
  }
  const project = pickByHandle(await repo.findDefiLlamaByTwitter(handle), handle, displayName);
  return project ? { project, matchedBy: "handle" } : null;
}

/** The fundamentals block for a report, or null. Never throws: DefiLlama trouble must not fail an audit. */
export async function fundamentalsFor(
  m: { target: AccountLike; peers: { list: { handle: string; displayName: string | null; medianViews: number | null }[] } },
  repo: AuditRepository,
): Promise<Fundamentals | null> {
  try {
    const fetchedAt = await repo.defiLlamaFetchedAt();
    if (!fetchedAt) return null;
    const t = m.target;
    const resolved = await resolveProject(t.profile.handle, t.profile.displayName, repo);
    if (!resolved) return null;
    // Only the peer group, so "among N <peer group>" stays true (a competitor counts when it's in the group).
    const candidates = m.peers.list.filter((c, i, all) => all.findIndex((x) => x.handle.toLowerCase() === c.handle.toLowerCase()) === i);
    const peers = await Promise.all(
      candidates.map(async (c) => ({ handle: c.handle, medianViews: c.medianViews, project: (await resolveProject(c.handle, c.displayName, repo))?.project ?? null })),
    );
    return computeFundamentals({ handle: t.profile.handle, medianViews: t.metrics.medianViews, project: resolved.project, matchedBy: resolved.matchedBy }, peers, fetchedAt);
  } catch (err) {
    console.warn(`[defillama] fundamentals skipped: ${(err as Error).message}`);
    return null;
  }
}

type AccountLike = { profile: { handle: string; displayName: string | null }; metrics: { medianViews: number | null } };
