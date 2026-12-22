import { z } from "zod";
import { AuditReportSchema, QuickWinSchema, ScoredCategorySchema } from "@/lib/audit/schema";
import { AFFILIATE_ROLES, PILLAR_KEYS } from "@/lib/intelligence/schemas";

export const PIPELINE_VERSION = "v2";

export const GAP_TYPES = ["hooks", "cadence", "replies", "repostCrowding", "topics"] as const;

export const ScrapedPostSchema = z.object({
  id: z.string(),
  url: z.string(),
  text: z.string(),
  createdAt: z.string(),
  kind: z.enum(["post", "reply", "repost", "quote"]),
  views: z.number().nullable(),
  likes: z.number(),
  replies: z.number(),
  reposts: z.number(),
  quotes: z.number(),
  bookmarks: z.number(),
});

export const ScrapedProfileSchema = z.object({
  handle: z.string(),
  displayName: z.string().nullable(),
  bio: z.string().nullable(),
  followers: z.number().nullable(),
  avatarUrl: z.string().nullable(),
});

export const AccountMetricsSchema = z.object({
  posts30d: z.number(),
  postsPerWeek: z.number(),
  medianViews: z.number().nullable(),
  p25Views: z.number().nullable(),
  p75Views: z.number().nullable(),
  bestPostId: z.string().nullable(),
  worstPostId: z.string().nullable(),
  medianLikes: z.number().nullable(),
  engagementPerView: z.number().nullable(),
  replies30d: z.number().nullable(),
  repliesPerDay: z.number().nullable(),
  medianReplyViews: z.number().nullable(),
  repostShare: z.number().nullable(),
  postsCapped: z.boolean().default(false),
});

export const AccountSectionSchema = z.object({
  profile: ScrapedProfileSchema,
  metrics: AccountMetricsSchema,
  /** Own posts in the window, newest first. */
  posts: z.array(ScrapedPostSchema),
  /** false when reply numbers couldn't be fetched (then they are unknown, not zero). */
  repliesFetched: z.boolean(),
});
export type AccountSection = z.infer<typeof AccountSectionSchema>;

export const PeerSummarySchema = z.object({
  handle: z.string(),
  displayName: z.string().nullable(),
  curated: z.boolean(),
  medianViews: z.number().nullable(),
  postsPerWeek: z.number(),
  repliesPerDay: z.number().nullable(),
  posts30d: z.number(),
});
export type PeerSummary = z.infer<typeof PeerSummarySchema>;

export const GapSizeSchema = z.object({
  type: z.enum(GAP_TYPES),
  shortfall: z.number(),
  severity: z.enum(["high", "medium", "low"]),
});

/** DefiLlama data shown in a report. Every place this is rendered credits DefiLlama with a link. */
export const FundamentalsSchema = z.object({
  source: z.literal("defillama"),
  /** When DefiLlama's data was fetched (ISO). */
  fetchedAt: z.string(),
  /** How the target was linked: our checked peer list, or its X handle on DefiLlama plus a name check. */
  matchedBy: z.enum(["peer-list", "handle"]),
  project: z.object({ name: z.string(), slug: z.string() }),
  tvl: z.number(),
  tvlRank: z.object({ rank: z.number(), of: z.number() }),
  viewsRank: z.object({ rank: z.number(), of: z.number() }),
  /** Accounts in the comparison, biggest TVL first. */
  rows: z.array(z.object({ handle: z.string(), project: z.string(), slug: z.string(), tvl: z.number(), medianViews: z.number(), you: z.boolean() })),
});
export type Fundamentals = z.infer<typeof FundamentalsSchema>;

/** Accounts linked to a project: our curated map merged with handles its bio mentions. */
export const AffiliateItemSchema = z.object({
  handle: z.string(),
  /** null when only the bio mentions it. */
  role: z.enum(AFFILIATE_ROLES).nullable(),
  note: z.string().nullable(),
  inBio: z.boolean(),
});
export type AffiliateItem = z.infer<typeof AffiliateItemSchema>;

export const MeasuredSectionSchema = z.object({
  target: AccountSectionSchema,
  competitor: AccountSectionSchema,
  classification: z.object({ chain: z.string(), category: z.string(), source: z.enum(["tracked", "defillama", "model"]) }),
  /** Plain-language peer group, e.g. "Solana lending & credit projects". */
  scopeLabel: z.string(),
  peers: z.object({
    scope: z.enum(["chain+category", "category"]),
    list: z.array(PeerSummarySchema),
    /** Model-suggested accounts: shown in this report only, never in benchmarks. */
    suggested: z.array(PeerSummarySchema),
  }),
  /** Top peer posts by views (for rewrites and the topic map). */
  peerPosts: z.array(ScrapedPostSchema.extend({ handle: z.string() })),
  benchmark: z.object({
    value: z.number().nullable(),
    basis: z.enum(["peers", "competitor", "none"]),
    peerCount: z.number(),
    handles: z.array(z.string()),
    /** true when model-suggested peers fill in for missing curated ones (this report only). */
    includesSuggested: z.boolean().optional(),
  }),
  lostReach: z
    .object({ perMonth: z.number(), leading: z.boolean(), benchmark: z.number(), targetMedian: z.number(), posts30d: z.number() })
    .nullable(),
  rank: z.object({ rank: z.number(), of: z.number() }).nullable(),
  gapSizes: z.array(GapSizeSchema),
  /** DefiLlama TVL vs X views among peers DefiLlama tracks; null when not enough data. */
  fundamentals: FundamentalsSchema.nullable().default(null),
  /** Affiliates & ecosystem; empty on reports made before this section existed. */
  affiliates: z.object({ target: z.array(AffiliateItemSchema), competitor: z.array(AffiliateItemSchema) }).default({ target: [], competitor: [] }),
});
export type MeasuredSection = z.infer<typeof MeasuredSectionSchema>;

const GapItem = z.object({
  type: z.enum([...GAP_TYPES, "observation"]),
  title: z.string().min(1),
  explanation: z.string().min(1),
  fix: z.string().min(1),
  postIds: z.array(z.string()),
});
const Rewrite = z.object({ postId: z.string(), rewrite: z.string().min(1), why: z.string().min(1), beatenByPostId: z.string().nullable() });
const Topic = z.object({
  topic: z.string().min(1),
  targetPostIds: z.array(z.string()),
  competitorPostIds: z.array(z.string()),
  peerPostIds: z.array(z.string()),
});
const CategoryScore = z.object({ key: z.enum(PILLAR_KEYS), score: z.number().int().min(0).max(100), verdict: z.string().min(1) });

/** What the model must return (bounds enforced; we retry once if it doesn't fit). */
export const AnalysisOutputSchema = z.object({
  summary: z.string().min(1),
  categories: z.array(CategoryScore).length(4),
  gaps: z.array(GapItem).min(3).max(7),
  rewrites: z.array(Rewrite).max(3),
  topics: z.array(Topic).max(8),
  quickWins: z.array(QuickWinSchema).min(3).max(5),
});

/** What we store after dropping anything that cites posts the model wasn't given. */
export const AnalysisSectionSchema = AnalysisOutputSchema.extend({
  gaps: z.array(GapItem),
  rewrites: z.array(Rewrite),
  topics: z.array(Topic),
});
export type AnalysisSection = z.infer<typeof AnalysisSectionSchema>;

export const AuditV2ReportSchema = z.object({
  schemaVersion: z.literal(2),
  pipeline: z.literal("v2"),
  generatedAt: z.string(),
  /** Handles as the founder typed them (case kept). */
  targetHandle: z.string(),
  competitorHandle: z.string(),
  sample: z.boolean(),
  measured: MeasuredSectionSchema.nullable(),
  analysis: AnalysisSectionSchema.nullable(),
  categories: z.array(ScoredCategorySchema).nullable(),
  overallScore: z.number().nullable(),
  grade: z.string().nullable(),
  /** "grok-only" when live metrics were unavailable and the v1 report was produced instead. */
  fallback: z.literal("grok-only").nullable(),
  v1Report: AuditReportSchema.nullable(),
});
export type AuditV2Report = z.infer<typeof AuditV2ReportSchema>;

/** JSON Schema for the model, without bounds keywords (validated by zod afterwards). */
export function analysisJsonSchema(): Record<string, unknown> {
  const strip = (node: unknown): unknown => {
    if (Array.isArray(node)) return node.map(strip);
    if (!node || typeof node !== "object") return node;
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(node)) {
      if (["$schema", "minItems", "maxItems", "minLength", "maxLength", "minimum", "maximum"].includes(k)) continue;
      out[k] = strip(v);
    }
    if (out.type === "object" && out.properties) {
      out.additionalProperties = false;
      out.required = Object.keys(out.properties as object);
    }
    return out;
  };
  return strip(z.toJSONSchema(AnalysisOutputSchema)) as Record<string, unknown>;
}
