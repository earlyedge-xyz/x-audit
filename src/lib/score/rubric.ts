import type { PostFormat } from "@/lib/metrics/types";
import { displayTiers } from "@/lib/intelligence/display";
import type { AffiliateRole, CalibrationFile } from "@/lib/intelligence/schemas";

/** The 100-point rubric's names and types. Browser-safe; the numbers are in calibration.json. */
export const PILLARS = [
  { key: "reach", label: "Reach Efficiency", blurb: "Median views ÷ followers, and how much of your month rides on 2 posts" },
  { key: "engagement", label: "Engagement & Conviction", blurb: "Likes, replies and reposts per view, and conversation per 1K views" },
  { key: "content", label: "Content & Format Mix", blurb: "Original posts vs reposts, hook strength, and which formats earn views" },
  { key: "replies", label: "Reply Game", blurb: "Replies per day, views per reply, and replies that reach new people" },
  { key: "affiliates", label: "Affiliates & Ecosystem", blurb: "Founders, sub-brands and affiliates that amplify you" },
] as const;
export type PillarKey = (typeof PILLARS)[number]["key"];

export type Tier = CalibrationFile["tiers"][number]["label"];
/** Tier bands for drawing. To grade a score, use tierFor in ./pillars. */
export const TIERS = displayTiers;

export const FORMAT_LABEL: Record<PostFormat, string> = { text: "text", thread: "thread", media: "image/video", quote: "quote", link: "link" };

export interface Affiliate {
  handle: string;
  displayName: string | null;
  avatarUrl: string | null;
  followers: number | null;
  /** Own posts in the last 30 days; null when we couldn't fetch the account. */
  posts30d: number | null;
  /** Reposts + quotes of the main account in the last 30 days. */
  amplifications: number | null;
  /** How we found it: our curated map (affiliates.json), X's affiliate label, or an @handle in the bio. */
  source: "curated" | "x-affiliate" | "bio";
  /** From the curated map only. */
  role?: AffiliateRole;
  note?: string;
}
export interface AffiliateCheck {
  /** false when the lookup failed (then the score is conservative and says so). */
  checked: boolean;
  list: Affiliate[];
  /** Affiliated accounts X reports for a business account (X doesn't list them publicly). */
  xAffiliatesCount: number | null;
}

export interface ScorePart {
  label: string;
  /** Display value, e.g. "1.9%". */
  value: string;
  points: number;
  max: number;
}
export interface PillarScore {
  key: PillarKey;
  label: string;
  score: number;
  max: number;
  parts: ScorePart[];
  /** Plain notes, e.g. why a part was scored conservatively. */
  notes: string[];
}
export interface AccountScore {
  total: number;
  tier: Tier;
  pillars: PillarScore[];
}
