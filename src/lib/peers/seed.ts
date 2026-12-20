import type { AuditRepository } from "@/lib/repositories/types";
import seed from "./peers.seed.json";
import { isCategory, isChain } from "./taxonomy";

/**
 * Inserts seed accounts that aren't tracked yet (curated, active). Existing rows are left
 * alone, so manual edits and deactivations survive. Returns how many were added.
 */
export async function ensureSeeded(repo: AuditRepository): Promise<number> {
  const existing = new Set((await repo.listTrackedAccounts({})).map((a) => a.handle.toLowerCase()));
  let added = 0;
  for (const e of seed) {
    if (existing.has(e.handle.toLowerCase()) || !isChain(e.chain) || !isCategory(e.category)) continue;
    await repo.upsertTrackedAccount({
      handle: e.handle,
      displayName: e.displayName,
      chain: e.chain,
      category: e.category,
      curated: true,
      active: true,
      source: "seed",
      addedAt: new Date(),
    });
    added++;
  }
  return added;
}
