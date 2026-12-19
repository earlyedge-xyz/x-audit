import type { AuditReport, MetricsMode } from "@/lib/audit/schema";

export interface StoredAudit {
  id: string;
  targetHandle: string;
  competitorHandle: string;
  overallScore: number;
  grade: string;
  metricsMode: MetricsMode;
  provider: string;
  report: AuditReport;
  createdAt: Date;
}

export interface AuditRequestLog {
  auditId: string | null;
  targetHandle: string;
  competitorHandle: string;
  overallScore: number | null;
  cached: boolean;
  status: "created" | "cached" | "error";
  errorCode?: string | null;
  ipHash: string;
}

/**
 * Storage abstraction. The app only talks to this interface, so swapping SQLite/libSQL
 * for Supabase/Postgres means writing one new implementation.
 */
export interface AuditRepository {
  createAudit(audit: StoredAudit): Promise<void>;
  getAuditById(id: string): Promise<StoredAudit | null>;
  /** Most recent audit for a normalised pair created at or after `since`. */
  /** Most recent audit for this pair made by `provider` (so sample reports never stand in for live ones). */
  findRecentAudit(
    targetHandle: string,
    competitorHandle: string,
    since: Date,
    provider: string,
  ): Promise<StoredAudit | null>;
  logRequest(entry: AuditRequestLog): Promise<void>;
  /** Uncached audits (that hit the provider) from this IP since `since`. */
  countUncachedRequestsSince(ipHash: string, since: Date): Promise<number>;
}
