import { index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
import type { AuditReport } from "@/lib/audit/schema";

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
    reportJson: text("report_json", { mode: "json" }).$type<AuditReport>().notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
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

export type AuditRow = typeof audits.$inferSelect;
export type NewAuditRow = typeof audits.$inferInsert;
export type AuditRequestRow = typeof auditRequests.$inferSelect;
export type NewAuditRequestRow = typeof auditRequests.$inferInsert;
