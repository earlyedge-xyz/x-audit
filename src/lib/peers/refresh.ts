import "server-only";
import { canSpend } from "@/lib/apify/budget";
import { AccountNotFoundError, ApifyUnavailableError, fetchAccounts } from "@/lib/apify/client";
import { normalizeHandle } from "@/lib/audit/handles";
import { computeAccountMetrics } from "@/lib/metrics/account";
import type { AccountData } from "@/lib/metrics/types";
import type { AuditRepository } from "@/lib/repositories/types";
import { ensureSeeded } from "./seed";

/**
 * Accounts per Apify run. The scraper takes ~7 s per account and each run is cut off at ~85 s,
 * so 25 per run left the later accounts empty. 8 finishes in about a minute.
 */
export const BATCH = 8;
/** Apify runs at once. */
const PARALLEL = 3;
const POSTS_PER_PEER = 30;
const MAX_CHARGE_PER_BATCH_USD = 0.1;
/** Accounts refreshed within this long are skipped (the cron runs daily; each account weekly). */
export const PEER_REFRESH_AGE_MS = 6 * 86_400_000;
/** Don't start a round after this long: a round can take ~90 s and the function limit is 300 s. */
const TIME_BUDGET_MS = 190_000;

export interface RefreshResult {
  seeded: number;
  refreshed: number;
  deactivated: string[];
  skipped: "budget" | "apify" | null;
  pending: number;
}

/** Apify returned nothing for this account: no posts, no reposts and no profile. */
const isEmpty = (d: AccountData) => !d.posts.length && !d.repostCount && d.profile.followers == null;

type BatchOutcome = { data: Map<string, AccountData>; notFound: string[]; stop: RefreshResult["skipped"] };

async function fetchBatch(handles: string[], repo: AuditRepository, now: Date): Promise<BatchOutcome> {
  const opts = { repo, purpose: "peer-refresh" as const, postsPerAccount: POSTS_PER_PEER, repliesPerAccount: 0, now };
  try {
    return { data: await fetchAccounts(handles, { ...opts, maxChargeUsd: MAX_CHARGE_PER_BATCH_USD }), notFound: [], stop: null };
  } catch (err) {
    if (err instanceof ApifyUnavailableError) {
      console.error(`[refresh] Apify unavailable: ${err.message}`);
      return { data: new Map(), notFound: [], stop: "apify" };
    }
    if (handles.length === 1 && err instanceof AccountNotFoundError) return { data: new Map(), notFound: handles, stop: null };
    if (handles.length === 1) {
      console.error(`[refresh] stopping: ${(err as Error).message}`);
      return { data: new Map(), notFound: [], stop: "apify" };
    }
    // One unavailable handle fails the whole run: retry one by one.
    const out: BatchOutcome = { data: new Map(), notFound: [], stop: null };
    for (const h of handles) {
      const one = await fetchBatch([h], repo, now);
      for (const [k, v] of one.data) out.data.set(k, v);
      out.notFound.push(...one.notFound);
      if (one.stop) return { ...out, stop: one.stop };
    }
    return out;
  }
}

/**
 * Daily peer refresh: seed missing accounts, then fetch ~30 recent own posts for each active
 * tracked account not refreshed in 6 days, and save snapshots. An account is deactivated only
 * when Apify confirms it's missing or it comes back empty when fetched on its own (a batch can
 * be cut off part-way, leaving its later accounts empty).
 *
 * `started`: when the cron run began, so work done before this (DefiLlama) counts against the time budget.
 */
export async function refreshPeers(repo: AuditRepository, now = new Date(), started = Date.now()): Promise<RefreshResult> {
  const seeded = await ensureSeeded(repo);
  const active = await repo.listTrackedAccounts({ active: true, curated: true });
  const due: string[] = [];
  for (const a of active) {
    // Empty snapshots from older cut-off runs don't count as fresh.
    const snap = await repo.latestSnapshot(a.handle, PEER_REFRESH_AGE_MS);
    if (!snap?.data.posts.length) due.push(a.handle);
  }
  const result: RefreshResult = { seeded, refreshed: 0, deactivated: [], skipped: null, pending: 0 };

  const save = async (handle: string, d: AccountData) => {
    await repo.saveSnapshot(handle, "peer-refresh", d, computeAccountMetrics(d, now));
    result.refreshed++;
  };
  const byKey = new Map(due.map((h) => [normalizeHandle(h), h]));
  const done = new Set<string>();
  /** Runs handle groups PARALLEL at a time; returns the accounts that came back empty. */
  const run = async (groups: string[][]): Promise<string[]> => {
    const emptyOnes: string[] = [];
    for (let i = 0; i < groups.length && !result.skipped; i += PARALLEL) {
      if (Date.now() - started > TIME_BUDGET_MS) break;
      const round = groups.slice(i, i + PARALLEL);
      if (!(await canSpend(repo, "peer-refresh", MAX_CHARGE_PER_BATCH_USD * round.length, now))) {
        result.skipped = "budget";
        break;
      }
      const outcomes = await Promise.all(round.map((g) => fetchBatch(g, repo, now)));
      for (const [j, o] of outcomes.entries()) {
        const group = round[j];
        for (const h of o.notFound) {
          result.deactivated.push(h);
          done.add(normalizeHandle(h));
        }
        const got = group.map((h) => ({ h, d: o.data.get(normalizeHandle(h)) })).filter((x): x is { h: string; d: AccountData } => Boolean(x.d));
        if (group.length > 1 && got.length > 0 && got.every((x) => isEmpty(x.d))) {
          // Nothing for anyone in the run: an Apify problem, not N dead accounts.
          console.error(`[refresh] Apify returned nothing for a batch of ${group.length}; stopping`);
          result.skipped = "apify";
        }
        for (const { h, d } of got) {
          if (result.skipped === "apify" && isEmpty(d)) continue;
          if (isEmpty(d)) {
            emptyOnes.push(h);
            continue;
          }
          done.add(normalizeHandle(h));
          if (d.posts.length) await save(h, d); // a known account silent this month gets no empty snapshot
        }
        if (o.stop) result.skipped = o.stop;
      }
    }
    return emptyOnes;
  };

  const groups: string[][] = [];
  for (let i = 0; i < due.length; i += BATCH) groups.push(due.slice(i, i + BATCH));
  const emptyInBatch = await run(groups);
  // Fetched alone, an account that is still empty is really gone (or silent with no profile).
  const emptyAlone = emptyInBatch.length && !result.skipped ? await run(emptyInBatch.map((h) => [h])) : [];
  if (emptyAlone.length >= 3 && emptyAlone.length === emptyInBatch.length) {
    // Every retried account empty again: more likely Apify than that many dead accounts.
    console.error(`[refresh] ${emptyAlone.length} accounts empty even alone; keeping them active`);
    result.skipped = "apify";
  } else {
    for (const h of emptyAlone) {
      result.deactivated.push(h);
      done.add(normalizeHandle(h));
    }
  }
  result.pending = [...byKey.keys()].filter((k) => !done.has(k)).length;
  await repo.setTrackedActive(result.deactivated, false);
  return result;
}
