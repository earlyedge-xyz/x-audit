import type { Peer } from "@/lib/intelligence/schemas";
import type { AccountData, AccountMetrics, ScrapedPost } from "@/lib/metrics/types";

export function makePost(id: string, views: number | null, createdAt: string, over: Partial<ScrapedPost> = {}): ScrapedPost {
  return { id, url: `https://x.com/a/status/${id}`, text: `post ${id}`, createdAt, kind: "post", views, likes: 10, replies: 1, reposts: 2, quotes: 0, bookmarks: 0, ...over };
}

export function makeData(handle: string, posts: ScrapedPost[] = [], over: Partial<AccountData> = {}): AccountData {
  return {
    profile: { handle, displayName: handle, bio: "bio", followers: 1000, avatarUrl: null },
    posts,
    replies: [],
    repostCount: 0,
    fetchedAt: new Date().toISOString(),
    ...over,
  };
}

export function makeMetrics(over: Partial<AccountMetrics> = {}): AccountMetrics {
  return {
    posts30d: 10, postsPerWeek: 2.3, medianViews: 1000, p25Views: 500, p75Views: 2000, bestPostId: null, worstPostId: null,
    medianLikes: 10, engagementPerView: 0.01, replies30d: 0, repliesPerDay: 0, medianReplyViews: null, repostShare: 0, postsCapped: false, ...over,
  };
}

/** A made-up peer-list entry, so tests don't depend on data/audit-intelligence/ (the bot changes it weekly). */
export function makePeer(over: Partial<Peer> = {}): Peer {
  return { handle: "peer_a", chain: "solana", category: "dex", followers: null, medianViews: null, postsPerWeek: null, repliesPerDay: null, ...over };
}
