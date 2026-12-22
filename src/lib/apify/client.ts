import "server-only";
import { normalizeHandle } from "@/lib/audit/handles";
import type { AccountData } from "@/lib/metrics/types";
import type { ApifyPurpose, AuditRepository } from "@/lib/repositories/types";
import { estimateCostUsd, monthKey } from "./budget";
import { coverage, findUnavailable, normaliseItems } from "./normalise";

export class ApifyUnavailableError extends Error {
  constructor(message: string, opts?: { cause?: unknown }) {
    super(message, opts);
    this.name = "ApifyUnavailableError";
  }
}

export class AccountNotFoundError extends Error {
  constructor(
    public readonly handle: string,
    public readonly reason: "not_found" | "private" | "suspended",
  ) {
    super(`@${handle} is ${reason}`);
    this.name = "AccountNotFoundError";
  }
}

const ACTOR = process.env.APIFY_ACTOR_ID || "xquik~x-tweet-scraper";
const TIMEOUT_MS = 90_000;
const WINDOW_DAYS = 30;

/**
 * Actor input (checked against xquik/x-tweet-scraper's input schema, build 1.12.460):
 * - "posts": mode profileTweets with replies excluded. Native reposts are excluded by the
 *   actor unless asked for; audits ask for them only to count them (repost share).
 * - "replies": mode profileReplies returns posts and replies, so tweetTypes.replies keeps replies only.
 */
export function buildInput(
  handles: string[],
  kind: "posts" | "replies",
  maxItemsPerTarget: number,
  now: Date,
  includeReposts = false,
): Record<string, unknown> {
  return {
    twitterHandles: handles,
    mode: kind === "posts" ? "profileTweets" : process.env.APIFY_REPLIES_MODE || "profileReplies",
    since: new Date(now.getTime() - WINDOW_DAYS * 86_400_000).toISOString().slice(0, 10),
    queryType: "Latest",
    maxItemsPerTarget,
    fieldStyle: "camelCase",
    tweetTypes: kind === "posts" ? { excludeReplies: true } : { replies: true },
    ...(kind === "posts" && includeReposts ? { "include:nativeretweets": true } : {}),
  };
}

type RunResult = { items: unknown[]; costUsd: number };

async function runActor(input: Record<string, unknown>, maxChargeUsd: number): Promise<RunResult> {
  const token = process.env.APIFY_TOKEN;
  if (!token) throw new ApifyUnavailableError("APIFY_TOKEN is not set");
  const url =
    `https://api.apify.com/v2/acts/${ACTOR}/run-sync-get-dataset-items` +
    `?maxTotalChargeUsd=${maxChargeUsd}&timeout=${Math.floor(TIMEOUT_MS / 1000) - 5}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  let res: Response;
  try {
    res = await fetch(url, {
      method: "POST",
      // Token in a header, not the URL, so it can't end up in proxy or access logs.
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify(input),
      signal: controller.signal,
      cache: "no-store",
    });
  } catch (err) {
    // The run may still have charged up to its cap (e.g. a timeout): count the cap as spent.
    throw Object.assign(new ApifyUnavailableError(`Apify request failed: ${(err as Error).message}`, { cause: err }), { chargedUsd: maxChargeUsd });
  } finally {
    clearTimeout(timer);
  }
  if (!res.ok) {
    const detail = (await res.text().catch(() => "")).slice(0, 300);
    // 4xx means the run never started (bad input, no credit); 5xx may have charged up to the cap.
    throw Object.assign(new ApifyUnavailableError(`Apify HTTP ${res.status}: ${detail}`), { status: res.status, chargedUsd: res.status >= 500 ? maxChargeUsd : 0 });
  }
  const data = (await res.json().catch(() => null)) as unknown;
  if (!Array.isArray(data)) throw new ApifyUnavailableError("Apify returned no dataset items");
  const headerCost = Number(res.headers.get("x-apify-usage-total-usd"));
  return { items: data, costUsd: Number.isFinite(headerCost) && headerCost > 0 ? headerCost : estimateCostUsd(data.length) };
}

export interface FetchOptions {
  repo: AuditRepository;
  purpose: ApifyPurpose;
  postsPerAccount: number;
  repliesPerAccount: number;
  maxChargeUsd: number;
  now: Date;
  /** Fetch reposts too, only to count them (repost share). Without it repostCount is null (unknown). */
  includeReposts?: boolean;
}

/** Fetches 30 days of own posts (and optionally replies) for each handle. Keys are lowercase handles. */
export async function fetchAccounts(handles: string[], o: FetchOptions): Promise<Map<string, AccountData>> {
  if (!handles.length) return new Map();
  const record = (r: RunResult) =>
    o.repo
      .recordApifyUsage({ month: monthKey(o.now), purpose: o.purpose, rows: r.items.length, costUsd: r.costUsd })
      .catch((err) => console.error("[apify] failed to record usage", err));
  const recordFailure = async (err: unknown) => {
    const charged = (err as { chargedUsd?: number })?.chargedUsd ?? 0;
    if (charged > 0) await record({ items: [], costUsd: charged });
  };

  const wantReplies = o.repliesPerAccount > 0;
  const includeReposts = Boolean(o.includeReposts);
  const [postsResult, repliesRun] = await Promise.all([
    runActor(buildInput(handles, "posts", o.postsPerAccount, o.now, includeReposts), o.maxChargeUsd).catch(async (err) => {
      await recordFailure(err);
      return err as Error;
    }),
    wantReplies
      ? runActor(buildInput(handles, "replies", o.repliesPerAccount, o.now), o.maxChargeUsd).catch(async (err) => {
          await recordFailure(err);
          console.warn(`[apify] replies fetch failed, reply numbers will be unknown: ${(err as Error).message}`);
          return null;
        })
      : Promise.resolve(null),
  ]);
  if (postsResult instanceof Error) {
    if (repliesRun) await record(repliesRun);
    throw postsResult;
  }
  const postsRun = postsResult;
  await record(postsRun);
  if (repliesRun) await record(repliesRun);

  const allItems = [...postsRun.items, ...(repliesRun?.items ?? [])];
  const unavailable = findUnavailable(allItems, handles);
  if (unavailable) throw new AccountNotFoundError(handles.find((h) => normalizeHandle(h) === unavailable.handle) ?? unavailable.handle, unavailable.reason);

  const grouped = normaliseItems(allItems, handles);
  const covered = coverage(postsRun.items, handles);
  const fetchedAt = o.now.toISOString();
  const out = new Map<string, AccountData>();
  for (const h of handles) {
    const k = normalizeHandle(h);
    const g = grouped.get(k)!;
    out.set(k, {
      profile: g.profile ?? { handle: h, displayName: null, bio: null, followers: null, avatarUrl: null },
      posts: g.posts,
      replies: g.replies,
      repostCount: includeReposts ? g.repostCount : null,
      amplified: g.amplified,
      fetchedAt,
      repliesFetched: wantReplies ? repliesRun !== null : false,
      postsCapped: (covered.get(k)?.count ?? 0) >= o.postsPerAccount,
      postsCoveredFrom: covered.get(k)?.oldest ?? null,
    });
  }
  return out;
}
