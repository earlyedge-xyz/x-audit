import type { MeasuredSection } from "@/lib/audit/v2/schema";
import type { ScrapedPost } from "@/lib/metrics/types";

export type PostRef = { post: ScrapedPost; handle: string; who: "you" | "competitor" | "peer" };

/** Every post the report knows about, by id (the analysis cites these ids). */
export function postLookup(m: MeasuredSection): Map<string, PostRef> {
  const map = new Map<string, PostRef>();
  for (const p of m.target.posts) map.set(p.id, { post: p, handle: m.target.profile.handle, who: "you" });
  for (const p of m.competitor.posts) map.set(p.id, { post: p, handle: m.competitor.profile.handle, who: "competitor" });
  for (const p of m.peerPosts) map.set(p.id, { post: p, handle: p.handle, who: "peer" });
  return map;
}
