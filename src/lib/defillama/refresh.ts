import type { AuditRepository } from "@/lib/repositories/types";
import { aggregateProjects } from "./aggregate";
import { fetchDefiLlama } from "./client";
import { curatedIds, MIN_TVL_USD } from "./match";

/** A real snapshot has well over a thousand DeFi projects; far fewer means a degraded response. */
export const MIN_PROJECTS = 500;

/** We told DefiLlama we'd fetch about once a week. */
export const DEFILLAMA_REFRESH_MS = 6 * 24 * 60 * 60 * 1000;

export type DefiLlamaRefresh = { status: "fresh" } | { status: "updated"; projects: number } | { status: "failed"; error: string };

/** Weekly snapshot of DefiLlama projects. Never throws; a failure keeps the previous snapshot. */
export async function refreshDefiLlama(repo: AuditRepository, now = new Date(), fetchData = fetchDefiLlama): Promise<DefiLlamaRefresh> {
  try {
    const last = await repo.defiLlamaFetchedAt();
    if (last && now.getTime() - last.getTime() < DEFILLAMA_REFRESH_MS) return { status: "fresh" };
    const { protocols, parents } = await fetchData();
    const projects = aggregateProjects(protocols, parents, { minTvl: MIN_TVL_USD, keepIds: curatedIds() });
    if (projects.length < MIN_PROJECTS) return { status: "failed", error: `DefiLlama returned only ${projects.length} projects; kept the previous snapshot` };
    await repo.replaceDefiLlamaProjects(projects, now);
    return { status: "updated", projects: projects.length };
  } catch (err) {
    return { status: "failed", error: (err as Error).message };
  }
}
