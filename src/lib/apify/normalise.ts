import { normalizeHandle } from "@/lib/audit/handles";
import type { PostKind, ScrapedPost, ScrapedProfile } from "@/lib/metrics/types";

export interface NormalisedAccount {
  profile: ScrapedProfile | null;
  posts: ScrapedPost[];
  replies: ScrapedPost[];
  repostCount: number;
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v : null);
const numOrNull = (v: unknown): number | null => {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string" && v.trim() && Number.isFinite(Number(v))) return Number(v);
  return null;
};
const pick = (o: Obj, ...keys: string[]) => {
  for (const k of keys) if (o[k] !== undefined && o[k] !== null) return o[k];
  return undefined;
};

function toIso(v: unknown): string | null {
  const s = str(v);
  if (!s) return null;
  const t = Date.parse(s);
  return Number.isFinite(t) ? new Date(t).toISOString() : null;
}

function authorOf(item: Obj): Obj {
  return isObj(item.author) ? item.author : isObj(item.user) ? item.user : {};
}

function usernameOf(item: Obj): string | null {
  const a = authorOf(item);
  return str(pick(a, "userName", "username", "screenName", "screen_name")) ?? str(pick(item, "authorUsername", "authorUserName", "username"));
}

function kindOf(item: Obj): PostKind {
  if (item.isRetweet === true || item.isRepost === true || isObj(item.retweetedTweet) || isObj(item.retweeted_tweet)) return "repost";
  if (item.isReply === true || str(item.inReplyToId) || str(item.inReplyToStatusId)) return "reply";
  if (item.isQuote === true || item.isQuoteStatus === true || isObj(item.quotedTweet) || isObj(item.quoted_tweet)) return "quote";
  return "post";
}

function toPost(item: Obj, kind: PostKind, handle: string): ScrapedPost | null {
  const id = str(pick(item, "id", "tweetId", "id_str"));
  const createdAt = toIso(pick(item, "createdAt", "created_at"));
  if (!id || !/^\d+$/.test(id) || !createdAt) return null;
  const unknown = Array.isArray(item.unknownCounts) ? item.unknownCounts : [];
  const count = (...keys: string[]) => numOrNull(pick(item, ...keys)) ?? 0;
  const url = str(pick(item, "url", "twitterUrl")) ?? `https://x.com/${handle}/status/${id}`;
  return {
    id,
    url: url.replace("://twitter.com/", "://x.com/"),
    text: str(pick(item, "text", "fullText", "full_text")) ?? "",
    createdAt,
    kind,
    views: unknown.includes("viewCount") ? null : numOrNull(pick(item, "viewCount", "views", "view_count")),
    likes: count("likeCount", "favoriteCount", "favorite_count"),
    replies: count("replyCount", "reply_count"),
    reposts: count("retweetCount", "repostCount", "retweet_count"),
    quotes: count("quoteCount", "quote_count"),
    bookmarks: count("bookmarkCount", "bookmark_count"),
  };
}

function toProfile(item: Obj, handle: string): ScrapedProfile {
  const a = authorOf(item);
  return {
    handle,
    displayName: str(pick(a, "name", "displayName")) ?? str(item.authorName),
    bio: str(pick(a, "description", "bio")) ?? str(item.authorDescription),
    followers: numOrNull(pick(a, "followers", "followersCount", "followers_count")) ?? numOrNull(item.authorFollowers),
    avatarUrl: str(pick(a, "profilePicture", "profileImageUrl", "profile_image_url_https")) ?? str(item.authorProfilePicture),
  };
}

/** Prefer the most complete profile seen (some items carry a trimmed author object). */
function richer(a: ScrapedProfile | null, b: ScrapedProfile): ScrapedProfile {
  if (!a) return b;
  return {
    handle: a.handle,
    displayName: a.displayName ?? b.displayName,
    bio: a.bio ?? b.bio,
    followers: a.followers ?? b.followers,
    avatarUrl: a.avatarUrl ?? b.avatarUrl,
  };
}

/**
 * Groups scraper items by requested handle. Reposts are counted, never returned (their views
 * belong to the original author). Missing view counts stay null rather than 0.
 */
export function normaliseItems(items: unknown[], handles: string[]): Map<string, NormalisedAccount> {
  const out = new Map<string, NormalisedAccount>();
  for (const h of handles) out.set(normalizeHandle(h), { profile: null, posts: [], replies: [], repostCount: 0 });
  const seen = new Set<string>();

  for (const item of items) {
    if (!isObj(item)) continue;
    const username = usernameOf(item);
    if (!username) continue;
    const acc = out.get(username.toLowerCase());
    if (!acc) continue;
    acc.profile = richer(acc.profile, toProfile(item, username));
    const kind = kindOf(item);
    if (kind === "repost") {
      acc.repostCount++;
      continue;
    }
    const post = toPost(item, kind, username);
    if (!post || seen.has(post.id)) continue;
    seen.add(post.id);
    (kind === "reply" ? acc.replies : acc.posts).push(post);
  }
  return out;
}

/** Per handle: how many items the run returned (all kinds) and the oldest item's date. */
export function coverage(items: unknown[], handles: string[]): Map<string, { count: number; oldest: string | null }> {
  const out = new Map(handles.map((h) => [normalizeHandle(h), { count: 0, oldest: null as string | null }]));
  for (const item of items) {
    if (!isObj(item)) continue;
    const c = out.get((usernameOf(item) ?? "").toLowerCase());
    if (!c) continue;
    c.count++;
    const at = toIso(pick(item, "createdAt", "created_at"));
    if (at && (!c.oldest || at < c.oldest)) c.oldest = at;
  }
  return out;
}

export type Unavailability = { handle: string; reason: "not_found" | "private" | "suspended" };

/** Reads explicit "no such account" style items the actor returns for a target. */
export function findUnavailable(items: unknown[], handles: string[]): Unavailability | null {
  const wanted = new Map(handles.map((h) => [normalizeHandle(h), normalizeHandle(h)]));
  for (const item of items) {
    if (!isObj(item)) continue;
    const message = [item.error, item.message, item.errorMessage, item.status].filter((v) => typeof v === "string").join(" ").toLowerCase();
    if (!message && item.noResults !== true) continue;
    const target = str(pick(item, "handle", "twitterHandle", "target", "username", "userName"));
    const handle = target ? wanted.get(normalizeHandle(target)) : undefined;
    if (!handle) continue;
    if (/suspend/.test(message)) return { handle, reason: "suspended" };
    if (/protect|private/.test(message)) return { handle, reason: "private" };
    if (/not.?found|doesn.?t exist|does not exist|no user|unknown user/.test(message)) return { handle, reason: "not_found" };
  }
  return null;
}
