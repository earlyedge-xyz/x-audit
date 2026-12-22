import "server-only";
import { canSpend } from "@/lib/apify/budget";
import { AccountNotFoundError, ApifyUnavailableError, fetchAccounts } from "@/lib/apify/client";
import { computeAccountMetrics } from "@/lib/metrics/account";
import type { AuditRepository } from "@/lib/repositories/types";
import { ensureSeeded } from "./seed";

const BATCH = 25;
const POSTS_PER_PEER = 30;
const MAX_CHARGE_PER_BATCH_USD = 0.3;
/** Stop starting new batches after this long (cron function limit is 300 s). */
const TIME_BUDGET_MS = 200_000;

export interface RefreshResult {
  seeded: number;
  refreshed: number;
  deactivated: string[];
  skipped: "budget" | "apify" | null;
  pending: number;
}

/**
 * Weekly peer refresh: seed missing accounts, then fetch ~30 recent own posts per active
 * tracked account and save snapshots. Accounts that return nothing at all (missing, renamed
 * or silent for 30 days) are deactivated so they stop counting as peers.
 */
/** Apify returned nothing for this account: no posts, no reposts and no profile. */
const isEmpty = (d: { posts: unknown[]; repostCount: number | null; profile: { followers: number | null } }) =>
  !d.posts.length && !d.repostCount && d.profile.followers == null;

/** `started`: when the cron run began, so work done before this (DefiLlama) counts against the time budget. */
export async function refreshPeers(repo: AuditRepository, now = new Date(), started = Date.now()): Promise<RefreshResult> {
  const seeded = await ensureSeeded(repo);
  const active = await repo.listTrackedAccounts({ active: true, curated: true });
  const result: RefreshResult = { seeded, refreshed: 0, deactivated: [], skipped: null, pending: 0 };

  for (let i = 0; i < active.length; i += BATCH) {
    const batch = active.slice(i, i + BATCH).map((a) => a.handle);
    if (Date.now() - started > TIME_BUDGET_MS) {
      result.pending = active.length - i;
      break;
    }
    if (!(await canSpend(repo, "peer-refresh", MAX_CHARGE_PER_BATCH_USD, now))) {
      result.skipped = "budget";
      result.pending = active.length - i;
      break;
    }
    let data;
    try {
      data = await fetchAccounts(batch, {
        repo,
        purpose: "peer-refresh",
        postsPerAccount: POSTS_PER_PEER,
        repliesPerAccount: 0,
        maxChargeUsd: MAX_CHARGE_PER_BATCH_USD,
        now,
      });
    } catch (err) {
      if (err instanceof ApifyUnavailableError) {
        console.error(`[refresh] Apify unavailable: ${err.message}`);
        result.skipped = "apify";
        result.pending = active.length - i;
        break;
      }
      // One unavailable handle shouldn't stop the batch: retry one by one. Only a confirmed
      // missing/suspended/protected account is deactivated; any other error stops the refresh.
      data = new Map();
      let stopped = false;
      for (const h of batch) {
        if (Date.now() - started > TIME_BUDGET_MS || !(await canSpend(repo, "peer-refresh", 0.05, now))) {
          stopped = true;
          break;
        }
        try {
          const one = await fetchAccounts([h], { repo, purpose: "peer-refresh", postsPerAccount: POSTS_PER_PEER, repliesPerAccount: 0, maxChargeUsd: 0.05, now });
          for (const [k, v] of one) data.set(k, v);
        } catch (e) {
          if (e instanceof AccountNotFoundError) {
            result.deactivated.push(h);
            continue;
          }
          console.error(`[refresh] stopping: ${(e as Error).message}`);
          stopped = true;
          break;
        }
      }
      if (stopped) {
        for (const [handle, d] of data) {
          if (!d.posts.length) continue;
          await repo.saveSnapshot(handle, "peer-refresh", d, computeAccountMetrics(d, now));
          result.refreshed++;
        }
        result.skipped = "apify";
        result.pending = active.length - i - data.size;
        break;
      }
    }
    // Nothing at all for any account in a multi-account batch means Apify returned nothing, not
    // that every account vanished: stop and keep everyone active.
    const returned = [...data.values()].filter((d) => !isEmpty(d));
    if (batch.length > 1 && data.size > 0 && returned.length === 0) {
      console.error(`[refresh] Apify returned no posts for a whole batch of ${batch.length}; stopping`);
      result.skipped = "apify";
      result.pending = active.length - i;
      break;
    }
    for (const [handle, d] of data) {
      if (isEmpty(d)) {
        result.deactivated.push(handle);
        continue;
      }
      if (!d.posts.length) continue; // known account, just silent this month: keep it, but no empty snapshot
      await repo.saveSnapshot(handle, "peer-refresh", d, computeAccountMetrics(d, now));
      result.refreshed++;
    }
  }
  await repo.setTrackedActive(result.deactivated, false);
  return result;
}
