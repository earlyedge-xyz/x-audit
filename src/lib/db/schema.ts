import { sql } from "drizzle-orm";
import { index, integer, real, sqliteTable, text } from "drizzle-orm/sqlite-core";
import type { StoredReport } from "@/lib/audit/storedReport";
import type { AccountData, AccountMetrics } from "@/lib/metrics/types";

/** One generated audit report. Rows are immutable; the id is the public share id. */
export const audits = sqliteTable(
  "audits",
  {
    id: text("id").primaryKey(),
    /** Normalised (lowercase, no @) handles — used as the cache key. */
    targetHandle: text("target_handle").notNull(),
    competitorHandle: text("competitor_handle").notNull(),
    overallScore: integer("overall_score").notNull(),
    grade: text("grade").notNull(),
    metricsMode: text("metrics_mode", { enum: ["qualitative", "exact"] }).notNull(),
    provider: text("provider").notNull(),
    reportJson: text("report_json", { mode: "json" }).$type<StoredReport>().notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    /** v2 pipeline progress. v1 rows default to "complete". */
    status: text("status", { enum: ["fetching", "measured", "analyzing", "complete", "failed"] }).notNull().default("complete"),
    stageError: text("stage_error"),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull().default(sql`0`),
    /** "v1" (single Grok call) or "v2" (measured pipeline). Part of the cache key. */
    pipeline: text("pipeline").notNull().default("v1"),
  },
  (t) => [index("audits_pair_created_idx").on(t.targetHandle, t.competitorHandle, t.createdAt)],
);

/** Every audit request (lead / analytics log + rate-limit ledger). */
export const auditRequests = sqliteTable(
  "audit_requests",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    auditId: text("audit_id"),
    targetHandle: text("target_handle").notNull(),
    competitorHandle: text("competitor_handle").notNull(),
    overallScore: integer("overall_score"),
    /** true when served from the 24h cache (does not count toward the rate limit). */
    cached: integer("cached", { mode: "boolean" }).notNull(),
    /** "created" | "cached" | "error" */
    status: text("status").notNull(),
    errorCode: text("error_code"),
    ipHash: text("ip_hash").notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (t) => [
    index("audit_requests_ip_created_idx").on(t.ipHash, t.createdAt),
    index("audit_requests_created_idx").on(t.createdAt),
  ],
);

/** Accounts used as peers (curated seed list, plus model-suggested ones awaiting approval). */
export const trackedAccounts = sqliteTable("tracked_accounts", {
  /** Lowercase, no @. */
  handle: text("handle").primaryKey(),
  displayName: text("display_name"),
  chain: text("chain").notNull(),
  category: text("category").notNull(),
  /** Only curated accounts feed other founders' benchmarks. */
  curated: integer("curated", { mode: "boolean" }).notNull(),
  /** Inactive accounts are skipped by the weekly refresh and peer selection. */
  active: integer("active", { mode: "boolean" }).notNull(),
  addedAt: integer("added_at", { mode: "timestamp_ms" }).notNull(),
  source: text("source", { enum: ["seed", "discovered"] }).notNull(),
});

/** Measured posts and metrics for one account at one moment. */
export const accountSnapshots = sqliteTable(
  "account_snapshots",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    handle: text("handle").notNull(),
    fetchedAt: integer("fetched_at", { mode: "timestamp_ms" }).notNull(),
    source: text("source", { enum: ["audit", "peer-refresh", "peer-discovery"] }).notNull(),
    dataJson: text("data_json", { mode: "json" }).$type<AccountData>().notNull(),
    metricsJson: text("metrics_json", { mode: "json" }).$type<AccountMetrics>().notNull(),
  },
  (t) => [index("account_snapshots_handle_fetched_idx").on(t.handle, t.fetchedAt)],
);

/** Apify spend ledger, used for the monthly budget cap. */
export const apifyUsage = sqliteTable(
  "apify_usage",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    month: text("month").notNull(),
    purpose: text("purpose", { enum: ["audit", "peer-refresh", "peer-discovery"] }).notNull(),
    rows: integer("rows").notNull(),
    costUsd: real("cost_usd").notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (t) => [index("apify_usage_month_purpose_idx").on(t.month, t.purpose)],
);

/**
 * Weekly snapshot of DefiLlama projects (DeFi categories, TVL ≥ $100K, plus curated ids).
 * Used with DefiLlama's permission; every report that shows this data credits DefiLlama.
 */
export const defillamaProjects = sqliteTable(
  "defillama_projects",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    slug: text("slug").notNull(),
    /** Lowercase handle as DefiLlama lists it (sometimes stale). */
    twitter: text("twitter"),
    url: text("url"),
    parentId: text("parent_id"),
    llamaCategory: text("llama_category"),
    /** Our category, null for non-DeFi. */
    category: text("category"),
    chain: text("chain").notNull(),
    tvl: real("tvl").notNull(),
    fetchedAt: integer("fetched_at", { mode: "timestamp_ms" }).notNull(),
  },
  (t) => [index("defillama_projects_twitter_idx").on(t.twitter)],
);

export type AuditRow = typeof audits.$inferSelect;
export type NewAuditRow = typeof audits.$inferInsert;
export type AuditRequestRow = typeof auditRequests.$inferSelect;
export type NewAuditRequestRow = typeof auditRequests.$inferInsert;
