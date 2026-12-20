/** Measured X data, as delivered by the scraper (never by the language model). */
export type PostKind = "post" | "reply" | "repost" | "quote";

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
}

export interface ScrapedProfile {
  handle: string;
  displayName: string | null;
  bio: string | null;
  followers: number | null;
  avatarUrl: string | null;
}

export interface AccountData {
  profile: ScrapedProfile;
  /** Own posts and quotes (no reposts, no replies). */
  posts: ScrapedPost[];
  replies: ScrapedPost[];
  /** Reposts seen in the window (counted only; their views belong to someone else). */
  repostCount: number | null;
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
  /** true when the fetch cap was hit: posts30d is a lower bound and postsPerWeek uses the span covered. */
  postsCapped: boolean;
}
