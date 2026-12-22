/** Measured X data, as delivered by the scraper (never by the language model). */
export type PostKind = "post" | "reply" | "repost" | "quote";
/** How a post is built. Older snapshots have none (treated as unknown, never guessed). */
export type PostFormat = "text" | "thread" | "media" | "quote" | "link";
export const POST_FORMATS: PostFormat[] = ["text", "thread", "media", "quote", "link"];

export interface ScrapedPost {
  id: string;
  url: string;
  text: string;
  createdAt: string;
  kind: PostKind;
  /** null when X did not report a view count. Never treated as 0. */
  views: number | null;
  likes: number;
  replies: number;
  reposts: number;
  quotes: number;
  bookmarks: number;
  format?: PostFormat;
  /** Replies: the account replied to (lower case). */
  inReplyTo?: string | null;
  /** The id of the conversation's first post. */
  conversationId?: string | null;
}

export interface ScrapedProfile {
  handle: string;
  displayName: string | null;
  bio: string | null;
  followers: number | null;
  avatarUrl: string | null;
  /** The organisation X shows this account as affiliated with (lower case). */
  affiliateOf?: string | null;
  /** How many affiliated accounts X reports for this (business) account. */
  affiliatesCount?: number | null;
}

export interface AccountData {
  profile: ScrapedProfile;
  /** Own posts and quotes (no reposts, no replies). */
  posts: ScrapedPost[];
  replies: ScrapedPost[];
  /** Reposts seen in the window (counted only; their views belong to someone else). */
  repostCount: number | null;
  /** Reposts and quotes in the window, by the original author (lower case): who this account amplifies. */
  amplified?: Record<string, number>;
  fetchedAt: string;
  /** false when replies weren't fetched (or the fetch failed): reply numbers are unknown, not zero. */
  repliesFetched?: boolean;
  /** true when the posts fetch hit its per-account cap, so it may not reach back the full 30 days. */
  postsCapped?: boolean;
  /** When capped: date of the oldest item fetched (the start of the span actually covered). */
  postsCoveredFrom?: string | null;
}

export interface AccountMetrics {
  posts30d: number;
  postsPerWeek: number;
  medianViews: number | null;
  p25Views: number | null;
  p75Views: number | null;
  bestPostId: string | null;
  worstPostId: string | null;
  medianLikes: number | null;
  engagementPerView: number | null;
  /** null when replies weren't fetched. */
  replies30d: number | null;
  repliesPerDay: number | null;
  medianReplyViews: number | null;
  repostShare: number | null;
  /** Reposts in the window (null when not fetched). */
  reposts30d?: number | null;
  /** Share of 30-day views from the two most-viewed posts (needs 4+ posts with views). */
  spikeShare?: number | null;
  /** Median over posts of (likes + replies + reposts) ÷ views. */
  medianEngagementRate?: number | null;
  /** Median over posts of replies received per 1,000 views. */
  repliesPer1kViews?: number | null;
  /** Share of posts whose opening line passes the hook checks (see hooks.ts). */
  hookPassRate?: number | null;
  /** Median views by format (formats with at least one post with views). */
  formats?: { format: PostFormat; posts: number; medianViews: number | null }[];
  /** Replies by where they went; null when replies weren't fetched. */
  replyMix?: { external: number; underOwnPosts: number; ownThreads: number } | null;
  /** true when the fetch cap was hit: posts30d is a lower bound and postsPerWeek uses the span covered. */
  postsCapped: boolean;
}
