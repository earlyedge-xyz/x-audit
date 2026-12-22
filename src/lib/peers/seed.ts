import { normalizeHandle } from "@/lib/audit/handles";
import { allPeers, type Peer } from "@/lib/intelligence";
import type { AuditRepository } from "@/lib/repositories/types";

/**
 * Brings the tracked accounts in line with cohorts.json, so merged bot PRs take effect on the
 * next cron run:
 * - new peers are added, and model-suggested accounts now on the list are promoted;
 * - name, chain and category follow the file; `active` is left alone, so accounts deactivated
 *   by the refresh or by hand stay off;
 * - peers dropped from the file are retired (kept, but uncurated and inactive).
 * Returns how many were added or promoted.
 */
export async function ensureSeeded(repo: AuditRepository, peers: Peer[] = allPeers): Promise<number> {
  // Empty only when cohorts.json failed validation: never retire everyone because of that.
  if (!peers.length) return 0;
  const existing = new Map((await repo.listTrackedAccounts({})).map((a) => [normalizeHandle(a.handle), a]));
  let added = 0;
  for (const p of peers) {
    const row = existing.get(normalizeHandle(p.handle));
    const next = { handle: p.handle, displayName: p.displayName ?? row?.displayName ?? null, chain: p.chain, category: p.category };
    if (!row || !row.curated) {
      await repo.upsertTrackedAccount({ ...next, curated: true, active: true, source: "seed", addedAt: row?.addedAt ?? new Date() });
      added++;
    } else if (row.displayName !== next.displayName || row.chain !== next.chain || row.category !== next.category) {
      await repo.upsertTrackedAccount({ ...row, ...next });
    }
  }
  const listed = new Set(peers.map((p) => normalizeHandle(p.handle)));
  for (const row of existing.values()) {
    if (row.source === "seed" && row.curated && !listed.has(normalizeHandle(row.handle))) {
      await repo.upsertTrackedAccount({ ...row, curated: false, active: false });
    }
  }
  return added;
}
