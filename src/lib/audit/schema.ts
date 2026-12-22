import { z } from "zod";
import { calibration } from "@/lib/intelligence";
import { GROK_ONLY_KEYS } from "@/lib/intelligence/schemas";

export type CategoryKey = (typeof GROK_ONLY_KEYS)[number];
const CATEGORY_LABELS: Record<CategoryKey, string> = {
  positioning: "Positioning & Bio Clarity",
  hooks: "Hook & Content Quality",
  narrativeGap: "Competitor Narrative Gap",
  cadence: "Cadence & Conversation Mix",
};

/** The Grok-only report's four weighted categories (weights come from calibration.json and total 100). Order is the display order. */
export const CATEGORY_DEFS = GROK_ONLY_KEYS.map((key) => ({ key, label: CATEGORY_LABELS[key], weight: calibration.grokOnlyRubric.pillarWeights[key] }));

export const MetricsModeSchema = z.enum(["qualitative", "exact"]);
export type MetricsMode = z.infer<typeof MetricsModeSchema>;

export const AccountStatusSchema = z.enum(["active", "private", "suspended", "not_found"]);
export type AccountStatus = z.infer<typeof AccountStatusSchema>;

export const AccountProfileSchema = z.object({
  handle: z.string().min(1),
  displayName: z.string().nullable(),
  bio: z.string().nullable(),
  status: AccountStatusSchema,
  /** Human-readable approximation, e.g. "~42K". Exact numbers arrive in Phase 2. */
  followersApprox: z.string().nullable(),
  /** e.g. "~2 posts/day, mostly threads" */
  postingPattern: z.string().nullable(),
});
export type AccountProfile = z.infer<typeof AccountProfileSchema>;

export const CategoryScoreSchema = z.object({
  key: z.enum(GROK_ONLY_KEYS),
  /** 0–100 quality score for this category; weighted points are derived server-side. */
  score: z.number().int().min(0).max(100),
  verdict: z.string().min(1),
});

export const IssueSchema = z.object({
  title: z.string().min(1),
  evidence: z.string().min(1),
  /** Link to the real post cited as evidence, if available. */
  postUrl: z.string().nullable(),
  fix: z.string().min(1),
  severity: z.enum(["high", "medium", "low"]),
});
export type Issue = z.infer<typeof IssueSchema>;

export const BenchmarkRowSchema = z.object({
  dimension: z.string().min(1),
  you: z.string().min(1),
  competitor: z.string().min(1),
  winner: z.enum(["you", "competitor", "tie"]),
});
export type BenchmarkRow = z.infer<typeof BenchmarkRowSchema>;

export const QuickWinSchema = z.object({
  title: z.string().min(1),
  detail: z.string().min(1),
  /** e.g. "Days 1–3" */
  timing: z.string().min(1),
});
export type QuickWin = z.infer<typeof QuickWinSchema>;

/**
 * What a data provider must return. This is also the strict JSON schema sent to Grok.
 * Keep every field required (use nullable for optional) — strict structured output needs it.
 */
export const ProviderAuditSchema = z.object({
  target: AccountProfileSchema,
  competitor: AccountProfileSchema,
  summary: z.string().min(1),
  categories: z.array(CategoryScoreSchema).length(4),
  issues: z.array(IssueSchema).min(3).max(5),
  benchmark: z.array(BenchmarkRowSchema).min(4).max(8),
  quickWins: z.array(QuickWinSchema).min(3).max(5),
});
export type ProviderAudit = z.infer<typeof ProviderAuditSchema>;

/** Phase 2: exact per-account metrics (only populated when metricsMode === "exact"). */
export const ExactAccountMetricsSchema = z.object({
  followers: z.number().int().nonnegative(),
  postsAnalyzed: z.number().int().nonnegative(),
  postsPerWeek: z.number().nonnegative(),
  avgLikes: z.number().nonnegative(),
  avgReposts: z.number().nonnegative(),
  avgReplies: z.number().nonnegative(),
  avgViews: z.number().nonnegative().nullable(),
  engagementRate: z.number().nonnegative(),
  replyShare: z.number().min(0).max(1),
});
export type ExactAccountMetrics = z.infer<typeof ExactAccountMetricsSchema>;

export const ExactMetricsSchema = z.object({
  target: ExactAccountMetricsSchema,
  competitor: ExactAccountMetricsSchema,
});
export type ExactMetrics = z.infer<typeof ExactMetricsSchema>;

export const ScoredCategorySchema = CategoryScoreSchema.extend({
  label: z.string(),
  weight: z.number(),
  /** Weighted points earned out of `weight`. */
  points: z.number(),
});
export type ScoredCategory = z.infer<typeof ScoredCategorySchema>;

/** What the server could confirm about a live audit (absent on sample and older reports). */
export const VerificationSchema = z.object({
  /** Number of X searches Grok actually ran. */
  xSearchCalls: z.number().int().nonnegative(),
  /** False when Grok fetched no profiles, so bios and follower counts were blanked. */
  profilesVerified: z.boolean(),
  /** Issues whose post link matched a post Grok actually fetched. */
  linkedIssues: z.number().int().nonnegative(),
  /** Issues whose post link was removed because it wasn't among fetched posts. */
  removedLinks: z.number().int().nonnegative(),
});
export type Verification = z.infer<typeof VerificationSchema>;

/** The stored, rendered report. */
export const AuditReportSchema = ProviderAuditSchema.omit({ categories: true }).extend({
  schemaVersion: z.literal(1),
  metricsMode: MetricsModeSchema,
  provider: z.string(),
  model: z.string().nullable(),
  generatedAt: z.string(),
  overallScore: z.number().int().min(0).max(100),
  grade: z.string(),
  categories: z.array(ScoredCategorySchema).length(4),
  exactMetrics: ExactMetricsSchema.nullable(),
  sources: z.array(z.string()),
  verification: VerificationSchema.nullable().optional(),
});
export type AuditReport = z.infer<typeof AuditReportSchema>;

/** JSON Schema for Grok structured output, derived from the zod schema. */
export function providerAuditJsonSchema(): Record<string, unknown> {
  const schema = z.toJSONSchema(ProviderAuditSchema) as Record<string, unknown>;
  delete schema.$schema;
  return schema;
}
