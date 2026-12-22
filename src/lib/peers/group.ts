import { normalizeHandle } from "@/lib/audit/handles";
import { MIN_BENCHMARK_PEERS, type PeerMetrics } from "@/lib/metrics/benchmark";
import type { AuditRepository, TrackedAccount } from "@/lib/repositories/types";

export const PEER_SNAPSHOT_MAX_AGE_MS = 8 * 86_400_000;
export type PeerScope = "chain+category" | "category";

async function withSnapshots(repo: AuditRepository, accounts: TrackedAccount[], exclude: Set<string>): Promise<PeerMetrics[]> {
  const out: PeerMetrics[] = [];
  for (const a of accounts) {
    if (exclude.has(a.handle)) continue;
    const snap = await repo.latestSnapshot(a.handle, PEER_SNAPSHOT_MAX_AGE_MS);
    // A snapshot without posts (an old empty refresh) can't be a benchmark.
    if (!snap || !snap.metrics.posts30d || snap.metrics.medianViews == null) continue;
    out.push({ handle: snap.data.profile.handle || a.handle, displayName: a.displayName ?? snap.data.profile.displayName, curated: a.curated, metrics: snap.metrics, followers: snap.data.profile.followers });
  }
  return out;
}

/** Curated, active peers with fresh data: same chain + category, widened to the category when under 3. */
export async function selectPeers(
  repo: AuditRepository,
  c: { chain: string; category: string },
  excludeHandles: string[],
): Promise<{ peers: PeerMetrics[]; scope: PeerScope }> {
  const exclude = new Set(excludeHandles.map(normalizeHandle));
  if (c.category === "other") return { peers: [], scope: "category" };
  const narrow = await withSnapshots(repo, await repo.listTrackedAccounts({ chain: c.chain, category: c.category, curated: true, active: true }), exclude);
  if (narrow.length >= MIN_BENCHMARK_PEERS && c.chain !== "other") return { peers: narrow, scope: "chain+category" };
  const wide = await withSnapshots(repo, await repo.listTrackedAccounts({ category: c.category, curated: true, active: true }), exclude);
  return { peers: wide, scope: "category" };
}
