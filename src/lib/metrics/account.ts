import { passesHook } from "./hooks";
import { POST_FORMATS, type AccountData, type AccountMetrics, type ScrapedPost } from "./types";

const DAY_MS = 86_400_000;

/** Linear-interpolation percentile (p in 0..1). null for an empty list. */
export function percentile(values: number[], p: number): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const pos = (sorted.length - 1) * Math.min(1, Math.max(0, p));
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

export function median(values: number[]): number | null {
  return percentile(values, 0.5);
}

function inWindow(posts: ScrapedPost[], now: Date, windowDays: number): ScrapedPost[] {
  const from = now.getTime() - windowDays * DAY_MS;
  return posts.filter((p) => {
    const t = Date.parse(p.createdAt);
    return Number.isFinite(t) && t >= from && t <= now.getTime() + DAY_MS;
  });
}

const knownViews = (posts: ScrapedPost[]) => posts.filter((p): p is ScrapedPost & { views: number } => typeof p.views === "number");

/** Per-account metrics over the last `windowDays` of own posts. Reposts never count. */
export function computeAccountMetrics(data: AccountData, now: Date, windowDays = 30): AccountMetrics {
  const own = inWindow(data.posts.filter((p) => p.kind === "post" || p.kind === "quote"), now, windowDays);
  const replies = inWindow(data.replies.filter((p) => p.kind === "reply"), now, windowDays);
  const withViews = knownViews(own);
  const views = withViews.map((p) => p.views);

  let best: (typeof withViews)[number] | null = null;
  let worst: (typeof withViews)[number] | null = null;
  for (const p of withViews) {
    if (!best || p.views > best.views) best = p;
    if (!worst || p.views < worst.views) worst = p;
  }

  // When the fetch cap was hit, the posts only reach back to the oldest item fetched: measure
  // the rhythm over that span instead of pretending it covers the whole window.
  const capped = Boolean(data.postsCapped);
  let spanDays = windowDays;
  if (capped && data.postsCoveredFrom) {
    const from = Date.parse(data.postsCoveredFrom);
    if (Number.isFinite(from)) spanDays = Math.min(windowDays, Math.max(1, (now.getTime() - from) / DAY_MS));
  }
  const repliesKnown = data.repliesFetched !== false;

  const totalViews = views.reduce((a, b) => a + b, 0);
  const totalEngagement = withViews.reduce((a, p) => a + p.likes + p.replies + p.reposts + p.quotes, 0);
  const repostShare =
    data.repostCount == null || data.repostCount + own.length === 0 ? null : data.repostCount / (data.repostCount + own.length);

  // Spike dependency: how much of the month's views the two biggest posts carry.
  const sortedViews = [...views].sort((a, b) => b - a);
  const spikeShare = views.length >= 4 && totalViews > 0 ? (sortedViews[0] + sortedViews[1]) / totalViews : null;
  const rates = withViews.filter((p) => p.views > 0);
  const handle = data.profile.handle.toLowerCase();
  const ownIds = new Set(data.posts.map((p) => p.id));
  const formats = POST_FORMATS.map((format) => {
    const inFormat = own.filter((p) => p.format === format);
    return { format, posts: inFormat.length, medianViews: median(knownViews(inFormat).map((p) => p.views)) };
  }).filter((f) => f.posts > 0);
  const reposts30d = data.repostCount ?? null;

  return {
    posts30d: own.length,
    postsPerWeek: (own.length / spanDays) * 7,
    medianViews: median(views),
    p25Views: percentile(views, 0.25),
    p75Views: percentile(views, 0.75),
    bestPostId: best?.id ?? null,
    worstPostId: worst?.id ?? null,
    medianLikes: median(own.map((p) => p.likes)),
    engagementPerView: totalViews > 0 ? totalEngagement / totalViews : null,
    replies30d: repliesKnown ? replies.length : null,
    repliesPerDay: repliesKnown ? replies.length / windowDays : null,
    medianReplyViews: repliesKnown ? median(knownViews(replies).map((p) => p.views)) : null,
    repostShare,
    reposts30d,
    spikeShare,
    medianEngagementRate: median(rates.map((p) => (p.likes + p.replies + p.reposts) / p.views)),
    repliesPer1kViews: median(rates.map((p) => (p.replies / p.views) * 1000)),
    hookPassRate: own.length ? own.filter((p) => passesHook(p.text)).length / own.length : null,
    formats,
    replyMix: repliesKnown
      ? {
          ownThreads: replies.filter((r) => r.inReplyTo === handle).length,
          underOwnPosts: replies.filter((r) => r.inReplyTo !== handle && r.conversationId != null && ownIds.has(r.conversationId)).length,
          external: replies.filter((r) => r.inReplyTo !== handle && !(r.conversationId != null && ownIds.has(r.conversationId))).length,
        }
      : null,
    postsCapped: capped,
  };
}
