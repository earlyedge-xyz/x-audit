import { normalizeHandle } from "@/lib/audit/handles";
import type { PostFormat, PostKind, ScrapedPost, ScrapedProfile } from "@/lib/metrics/types";

export interface NormalisedAccount {
  profile: ScrapedProfile | null;
  posts: ScrapedPost[];
  replies: ScrapedPost[];
  repostCount: number;
  /** Reposts and quotes by original author (lower case). */
  amplified: Record<string, number>;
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

const X_HOST = /^(https?:\/\/)?(www\.|mobile\.)?(x|twitter)\.com\//i;

/** Text / thread / media / quote / link, from the scraper's media, link and quote fields. */
export function formatOf(item: Obj, kind: PostKind, text: string): PostFormat {
  if (kind === "quote") return "quote";
  if (/🧵|\bthread\b|(^|\s)1\/\d*(\s|$)|\(1\/\d+\)/i.test(text)) return "thread";
  const media = pick(item, "media", "extendedEntities", "extended_entities");
  const mediaList = Array.isArray(media) ? media : isObj(media) && Array.isArray(media.media) ? media.media : [];
  const urlLists = ["mediaUrls", "imageUrls", "videoUrls", "gifUrls", "media_urls"].map((k) => item[k]).filter(Array.isArray) as unknown[][];
  if (mediaList.length || urlLists.some((l) => l.length)) return "media";
  if (isObj(item.card)) return "link";
  const entities = isObj(item.entities) ? item.entities : {};
  const urls = Array.isArray(entities.urls) ? entities.urls : [];
  const expanded = urls.map((u) => (isObj(u) ? str(pick(u, "expandedUrl", "expanded_url", "url")) : null)).filter((u): u is string => Boolean(u));
  if (expanded.some((u) => !X_HOST.test(u))) return "link";
  return "text";
}

/** The author of the reposted or quoted post (lower case), when the item carries it. */
function amplifiedAuthor(item: Obj, kind: PostKind): string | null {
  const inner = kind === "repost" ? pick(item, "retweetedTweet", "retweeted_tweet") : kind === "quote" ? pick(item, "quotedTweet", "quoted_tweet") : undefined;
  if (isObj(inner)) {
    const u = usernameOf(inner);
    if (u) return u.toLowerCase();
  }
  if (kind === "repost") {
    const m = /^RT @(\w{1,15}):/.exec(str(item.text) ?? "");
    if (m) return m[1].toLowerCase();
  }
  return null;
}

function toPost(item: Obj, kind: PostKind, handle: string): ScrapedPost | null {
  const id = str(pick(item, "id", "tweetId", "id_str"));
  const createdAt = toIso(pick(item, "createdAt", "created_at"));
  if (!id || !/^\d+$/.test(id) || !createdAt) return null;
  const unknown = Array.isArray(item.unknownCounts) ? item.unknownCounts : [];
  const count = (...keys: string[]) => numOrNull(pick(item, ...keys)) ?? 0;
  const url = str(pick(item, "url", "twitterUrl")) ?? `https://x.com/${handle}/status/${id}`;
  const text = str(pick(item, "text", "fullText", "full_text")) ?? "";
  const replyTo = str(pick(item, "inReplyToUsername", "in_reply_to_screen_name", "inReplyToScreenName"));
  return {
    id,
    url: url.replace("://twitter.com/", "://x.com/"),
    text,
    createdAt,
    kind,
    views: unknown.includes("viewCount") ? null : numOrNull(pick(item, "viewCount", "views", "view_count")),
    likes: count("likeCount", "favoriteCount", "favorite_count"),
    replies: count("replyCount", "reply_count"),
    reposts: count("retweetCount", "repostCount", "retweet_count"),
    quotes: count("quoteCount", "quote_count"),
    bookmarks: count("bookmarkCount", "bookmark_count"),
    format: kind === "reply" ? undefined : formatOf(item, kind, text),
    inReplyTo: kind === "reply" ? (replyTo?.toLowerCase() ?? null) : undefined,
    conversationId: str(pick(item, "conversationId", "conversation_id", "conversationIdStr")),
  };
}

/** A handle from an X profile URL inside any nested value (affiliate labels carry the org's link). */
function handleInLinks(v: unknown, depth = 0): string | null {
  if (depth > 4) return null;
  if (typeof v === "string") {
    const m = /(?:x|twitter)\.com\/(\w{1,15})(?:[/?#]|$)/i.exec(v);
    return m && !/^(i|home|search|intent)$/i.test(m[1]) ? m[1].toLowerCase() : null;
  }
  if (Array.isArray(v)) {
    for (const x of v) {
      const h = handleInLinks(x, depth + 1);
      if (h) return h;
    }
  } else if (isObj(v)) {
    for (const x of Object.values(v)) {
      const h = handleInLinks(x, depth + 1);
      if (h) return h;
    }
  }
  return null;
}

function toProfile(item: Obj, handle: string): ScrapedProfile {
  const a = authorOf(item);
  return {
    handle,
    displayName: str(pick(a, "name", "displayName")) ?? str(item.authorName),
    bio: str(pick(a, "description", "bio")) ?? str(item.authorDescription),
    followers: numOrNull(pick(a, "followers", "followersCount", "followers_count")) ?? numOrNull(item.authorFollowers),
    avatarUrl: str(pick(a, "profilePicture", "profileImageUrl", "profile_image_url_https")) ?? str(item.authorProfilePicture),
    affiliateOf:
      str(pick(a, "affiliateUsername"))?.replace(/^@/, "").toLowerCase() ??
      str(item.authorAffiliateUsername)?.replace(/^@/, "").toLowerCase() ??
      handleInLinks(pick(a, "affiliatesHighlightedLabel") ?? item.authorAffiliatesHighlightedLabel) ??
      null,
    affiliatesCount: numOrNull(pick(a, "businessAccountAffiliatesCount")) ?? numOrNull(item.authorBusinessAccountAffiliatesCount),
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
    affiliateOf: a.affiliateOf ?? b.affiliateOf ?? null,
    affiliatesCount: a.affiliatesCount ?? b.affiliatesCount ?? null,
  };
}

/**
 * Groups scraper items by requested handle. Reposts are counted, never returned (their views
 * belong to the original author). Missing view counts stay null rather than 0.
 */
export function normaliseItems(items: unknown[], handles: string[]): Map<string, NormalisedAccount> {
  const out = new Map<string, NormalisedAccount>();
  for (const h of handles) out.set(normalizeHandle(h), { profile: null, posts: [], replies: [], repostCount: 0, amplified: {} });
  const seen = new Set<string>();

  for (const item of items) {
    if (!isObj(item)) continue;
    const username = usernameOf(item);
    if (!username) continue;
    const acc = out.get(username.toLowerCase());
    if (!acc) continue;
    acc.profile = richer(acc.profile, toProfile(item, username));
    const kind = kindOf(item);
    const amp = kind === "repost" || kind === "quote" ? amplifiedAuthor(item, kind) : null;
    if (amp && amp !== username.toLowerCase()) acc.amplified[amp] = (acc.amplified[amp] ?? 0) + 1;
    if (kind === "repost") {
      acc.repostCount++;
      continue;
    }
    const post = toPost(item, kind, username);
    if (!post || seen.has(post.id)) continue;
    seen.add(post.id);
    (kind === "reply" ? acc.replies : acc.posts).push(post);
  }
  // A post the account continued with its own replies is a thread.
  for (const [handle, acc] of out) {
    const continued = new Set(acc.replies.filter((r) => r.inReplyTo === handle && r.conversationId).map((r) => r.conversationId));
    for (const p of acc.posts) if (p.format && p.format !== "quote" && continued.has(p.id)) p.format = "thread";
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
