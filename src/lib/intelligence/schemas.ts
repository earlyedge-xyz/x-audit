import { z } from "zod";
import { HANDLE_RE } from "@/lib/audit/handles";
import { CATEGORIES, CHAINS } from "@/lib/peers/taxonomy";

/**
 * Shapes of the bot-maintained files in data/audit-intelligence/. Objects are strict, so a
 * misspelt or unexpected key in a bot PR fails `npm run validate:intelligence`.
 */

/** The four scoring pillars, in display order. Labels live in lib/audit/schema.ts, weights in calibration.json. */
export const PILLAR_KEYS = ["positioning", "hooks", "narrativeGap", "cadence"] as const;
/** Vertical for hook patterns that work anywhere. */
export const GENERAL_VERTICAL = "general";

/** "2026-01-31" or a full ISO timestamp. */
const UpdatedAt = z.union([z.iso.date(), z.iso.datetime({ offset: true })], { error: "expected an ISO date (YYYY-MM-DD) or timestamp" });
const Handle = z.string().regex(HANDLE_RE, "expected an X handle without @ (1-15 letters, digits or _)");
const Slug = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "expected a lowercase slug, e.g. solana-defi");
const Text = (max: number) => z.string().trim().min(1).max(max);
/** Unknown measurements are null, never 0. */
const Count = z.number().nonnegative().nullable();
/** A fraction: 0.05 means 5%. */
const Rate = z.number().min(0).max(1, "rates are fractions: write 5% as 0.05").nullable();

function duplicates(values: string[]): number[] {
  const seen = new Set<string>();
  return values.flatMap((v, i) => (seen.has(v) ? [i] : (seen.add(v), [])));
}

export const PeerSchema = z.strictObject({
  handle: Handle,
  displayName: Text(80).optional(),
  chain: z.enum(CHAINS),
  /** Decides which accounts this peer is benchmarked against. */
  category: z.enum(CATEGORIES),
  /** Website-checked DefiLlama id. null = checked, no project. Omit when not checked. */
  defillamaId: z.string().min(1).nullable().optional(),
  /** Offered as a competitor suggestion on the landing page. */
  featured: z.boolean().optional(),
  followers: z.number().int().nonnegative().nullable(),
  medianViews: Count,
  postsPerWeek: Count,
  repliesPerDay: Count,
});

export const BaselinesSchema = z
  .strictObject({
    /** Median views per post ÷ followers. */
    medianReachRate: Rate,
    topQuartileReachRate: Rate,
    /** (likes + replies + reposts + quotes) ÷ views. */
    medianEngagementRate: Rate,
    medianPostsPerWeek: Count,
    medianRepliesPerDay: Count,
  })
  .refine((b) => b.medianReachRate == null || b.topQuartileReachRate == null || b.topQuartileReachRate >= b.medianReachRate, {
    path: ["topQuartileReachRate"],
    message: "must be at least medianReachRate",
  });

export const CohortSchema = z.strictObject({
  id: Slug,
  label: Text(60),
  updatedAt: UpdatedAt,
  baselines: BaselinesSchema,
  peers: z.array(PeerSchema).min(1),
});

export const CohortsFileSchema = z.strictObject({ cohorts: z.array(CohortSchema).min(1) }).superRefine((f, ctx) => {
  for (const i of duplicates(f.cohorts.map((c) => c.id))) {
    ctx.addIssue({ code: "custom", path: ["cohorts", i, "id"], message: `duplicate cohort id "${f.cohorts[i].id}"` });
  }
  const all = f.cohorts.flatMap((c, ci) => c.peers.map((p, pi) => ({ ci, pi, handle: p.handle.toLowerCase() })));
  for (const i of duplicates(all.map((p) => p.handle))) {
    ctx.addIssue({ code: "custom", path: ["cohorts", all[i].ci, "peers", all[i].pi, "handle"], message: `@${all[i].handle} is listed more than once (each peer belongs to one cohort)` });
  }
});

export const AFFILIATE_ROLES = ["founder", "exec", "sub-brand", "ecosystem"] as const;

export const AffiliateSchema = z.strictObject({
  handle: Handle,
  role: z.enum(AFFILIATE_ROLES),
  note: Text(200).optional(),
});

export const AffiliatesFileSchema = z.record(
  z.string().regex(/^[a-z0-9_]{1,15}$/, "keys are lowercase X handles without @"),
  z.strictObject({ updatedAt: UpdatedAt, affiliates: z.array(AffiliateSchema) }),
).superRefine((f, ctx) => {
  for (const [key, entry] of Object.entries(f)) {
    const handles = entry.affiliates.map((a) => a.handle.toLowerCase());
    for (const i of duplicates(handles)) ctx.addIssue({ code: "custom", path: [key, "affiliates", i, "handle"], message: "duplicate affiliate" });
    const self = handles.indexOf(key);
    if (self >= 0) ctx.addIssue({ code: "custom", path: [key, "affiliates", self, "handle"], message: "an account can't be its own affiliate" });
  }
});

export const HookPatternSchema = z.strictObject({
  /** A cohort id from cohorts.json, or "general". */
  vertical: Slug,
  format: z.enum(["text", "thread", "media", "quote"]),
  patternName: Text(80),
  whyItWorks: Text(400),
  exampleHandle: Handle,
  exampleUrl: z.string().regex(/^https:\/\/x\.com\/[A-Za-z0-9_]{1,15}\/status\/\d+$/, "expected https://x.com/<handle>/status/<id>").optional(),
});

export const WinningHooksFileSchema = z.strictObject({ updatedAt: UpdatedAt, patterns: z.array(HookPatternSchema) });

const Score = z.number().int().min(0).max(100);

export const CalibrationFileSchema = z
  .strictObject({
    updatedAt: UpdatedAt,
    /** Grade cutoffs, highest first. The last one starts at 0. */
    tiers: z.array(z.strictObject({ grade: Text(3), min: Score })).min(2),
    /** Points per pillar; they add up to 100. */
    pillarWeights: z.strictObject(Object.fromEntries(PILLAR_KEYS.map((k) => [k, Score])) as Record<(typeof PILLAR_KEYS)[number], typeof Score>),
    /** Score bands quoted to the model when it scores a pillar, highest first. */
    rubric: z.array(z.strictObject({ min: Score, max: Score, label: Text(80), detail: Text(300) }).refine((b) => b.min <= b.max, { message: "min must not exceed max" })).min(1),
    thresholds: z.strictObject({
      /** Shortfall (0-1) at which a measured gap counts as high / medium. */
      gapSeverity: z.strictObject({ high: z.number().gt(0).max(1), medium: z.number().gt(0).max(1) }).refine((s) => s.high > s.medium, { message: "high must be above medium" }),
      /** Peers needed before their top quarter is used as the benchmark. */
      minBenchmarkPeers: z.number().int().min(2).max(20),
      /** Overall score from which the ring is green / amber (red below). */
      scoreColors: z.strictObject({ good: Score, fair: Score }).refine((s) => s.good > s.fair, { message: "good must be above fair" }),
    }),
    /** Why the values are what they are. For people and the bot; never sent to the model. */
    notes: z.string().max(1000),
  })
  .superRefine((c, ctx) => {
    c.tiers.forEach((t, i) => {
      if (i && t.min >= c.tiers[i - 1].min) ctx.addIssue({ code: "custom", path: ["tiers", i, "min"], message: "tiers must go from highest to lowest" });
    });
    for (const i of duplicates(c.tiers.map((t) => t.grade))) ctx.addIssue({ code: "custom", path: ["tiers", i, "grade"], message: "duplicate grade" });
    if (c.tiers.at(-1)?.min !== 0) ctx.addIssue({ code: "custom", path: ["tiers"], message: "the lowest tier must start at 0" });
    const total = PILLAR_KEYS.reduce((s, k) => s + c.pillarWeights[k], 0);
    if (total !== 100) ctx.addIssue({ code: "custom", path: ["pillarWeights"], message: `weights must add up to 100 (got ${total})` });
  });

export type Peer = z.infer<typeof PeerSchema>;
export type Baselines = z.infer<typeof BaselinesSchema>;
export type Cohort = z.infer<typeof CohortSchema>;
export type CohortsFile = z.infer<typeof CohortsFileSchema>;
export type Affiliate = z.infer<typeof AffiliateSchema>;
export type AffiliateRole = Affiliate["role"];
export type AffiliatesFile = z.infer<typeof AffiliatesFileSchema>;
export type HookPattern = z.infer<typeof HookPatternSchema>;
export type WinningHooksFile = z.infer<typeof WinningHooksFileSchema>;
export type CalibrationFile = z.infer<typeof CalibrationFileSchema>;

export const INTELLIGENCE_FILES = {
  "cohorts.json": CohortsFileSchema,
  "affiliates.json": AffiliatesFileSchema,
  "winning-hooks.json": WinningHooksFileSchema,
  "calibration.json": CalibrationFileSchema,
} as const;
export type IntelligenceFile = keyof typeof INTELLIGENCE_FILES;

/** Every problem in the four parsed files, as "file: path: message". Empty when valid. */
export function intelligenceErrors(files: Record<IntelligenceFile, unknown>): string[] {
  const errors: string[] = [];
  for (const [name, schema] of Object.entries(INTELLIGENCE_FILES)) {
    const r = schema.safeParse(files[name as IntelligenceFile]);
    if (!r.success) errors.push(...r.error.issues.map((i) => `${name}: ${i.path.join(".") || "(root)"}: ${i.message}`));
  }
  // Cross-file: a pattern for an unknown vertical would never be used.
  const cohorts = CohortsFileSchema.safeParse(files["cohorts.json"]);
  const hooks = WinningHooksFileSchema.safeParse(files["winning-hooks.json"]);
  if (cohorts.success && hooks.success) {
    const ids = new Set([...cohorts.data.cohorts.map((c) => c.id), GENERAL_VERTICAL]);
    hooks.data.patterns.forEach((p, i) => {
      if (!ids.has(p.vertical)) errors.push(`winning-hooks.json: patterns.${i}.vertical: "${p.vertical}" is not a cohort id in cohorts.json (or "${GENERAL_VERTICAL}")`);
    });
  }
  return errors;
}
