import "server-only";
import { AuditError } from "@/lib/audit/errors";
import type { ExactAccountMetrics } from "@/lib/audit/schema";
import type { AuditDataProvider, AuditRequestInput, ProviderResult } from "./types";

/** Raw tweet shape we expect from an Apify X scraper actor (normalised). */
export interface ScrapedTweet {
  id: string;
  url: string;
  text: string;
  createdAt: string;
  likeCount: number;
  retweetCount: number;
  replyCount: number;
  quoteCount: number;
  viewCount: number | null;
  isReply: boolean;
  isQuote: boolean;
}

export interface ScrapedProfile {
  handle: string;
  displayName: string | null;
  bio: string | null;
  followers: number;
  protected: boolean;
  suspended: boolean;
}

/** Pure helper Phase 2 will use to turn scraped tweets into exact metrics. */
export function computeExactMetrics(profile: ScrapedProfile, tweets: ScrapedTweet[], lookbackDays: number): ExactAccountMetrics {
  const n = tweets.length || 1;
  const sum = (f: (t: ScrapedTweet) => number) => tweets.reduce((a, t) => a + f(t), 0);
  const views = tweets.filter((t) => t.viewCount != null);
  const avgLikes = sum((t) => t.likeCount) / n;
  const avgReposts = sum((t) => t.retweetCount) / n;
  const avgReplies = sum((t) => t.replyCount) / n;
  return {
    followers: profile.followers,
    postsAnalyzed: tweets.length,
    postsPerWeek: (tweets.length / Math.max(1, lookbackDays)) * 7,
    avgLikes,
    avgReposts,
    avgReplies,
    avgViews: views.length ? views.reduce((a, t) => a + (t.viewCount ?? 0), 0) / views.length : null,
    engagementRate: profile.followers ? (avgLikes + avgReposts + avgReplies) / profile.followers : 0,
    replyShare: tweets.filter((t) => t.isReply).length / n,
  };
}

/**
 * Phase 2 provider (stub). Plan:
 *  1. Run an Apify X scraper actor for both handles (profile + last N tweets).
 *  2. Map results to ScrapedProfile / ScrapedTweet; throw ACCOUNT_UNAVAILABLE if protected/suspended/missing.
 *  3. computeExactMetrics() for each account → ExactMetrics.
 *  4. Pass the scraped tweets to Grok (without x_search) for the qualitative sections, so
 *     issues cite real post URLs and the benchmark table uses exact numbers.
 *  5. Return { audit, exactMetrics, sources } with mode "exact".
 * No UI or DB change is needed — the report renders exact metrics when metricsMode === "exact".
 */
export class ApifyDataProvider implements AuditDataProvider {
  readonly name = "apify-exact";
  readonly mode = "exact" as const;

  constructor(private readonly opts: { token: string; actorId?: string; lookbackDays?: number }) {}

  async runAudit(input: AuditRequestInput): Promise<ProviderResult> {
    void input;
    void this.opts;
    throw new AuditError("CONFIG_ERROR", "Exact-metrics mode isn't available yet.");
  }
}
