import type { DefiLlamaProject } from "@/lib/defillama/aggregate";
import type { MetricsMode } from "@/lib/audit/schema";
import type { StoredReport } from "@/lib/audit/storedReport";
import type { AccountData, AccountMetrics } from "@/lib/metrics/types";

export type AuditStatus = "fetching" | "measured" | "analyzing" | "complete" | "failed";
export type SnapshotSource = "audit" | "peer-refresh" | "peer-discovery";
export type ApifyPurpose = "audit" | "peer-refresh" | "peer-discovery";
export const APIFY_PURPOSES: ApifyPurpose[] = ["audit", "peer-refresh", "peer-discovery"];

export interface StoredAudit {
  id: string;
  targetHandle: string;
  competitorHandle: string;
  overallScore: number;
  grade: string;
  metricsMode: MetricsMode;
  provider: string;
  report: StoredReport;
  createdAt: Date;
  status: AuditStatus;
  stageError: string | null;
  updatedAt: Date;
  pipeline: string;
}

export type AuditSummaryRow = Pick<StoredAudit, "targetHandle" | "competitorHandle" | "overallScore" | "grade" | "provider" | "createdAt">;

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

export interface TrackedAccount {
  handle: string;
  displayName: string | null;
  chain: string;
  category: string;
  curated: boolean;
  active: boolean;
  source: "seed" | "discovered";
  addedAt: Date;
}

export interface AccountSnapshot {
  data: AccountData;
  metrics: AccountMetrics;
  fetchedAt: Date;
}

export type AuditPatch = Partial<Pick<StoredAudit, "overallScore" | "grade" | "report">> & {
  status?: AuditStatus;
  stageError?: string | null;
};

/**
 * Storage abstraction. The app only talks to this interface, so swapping SQLite/libSQL
 * for Supabase/Postgres means writing one new implementation. Handles are lowercased inside.
 */
export interface AuditRepository {
  createAudit(audit: StoredAudit): Promise<void>;
  getAuditById(id: string): Promise<StoredAudit | null>;
  updateAudit(id: string, patch: AuditPatch): Promise<void>;
  /** Most recent *complete* audit for this pair made by `provider` (so sample reports never stand in for live ones). */
  findRecentAudit(targetHandle: string, competitorHandle: string, since: Date, provider: string): Promise<StoredAudit | null>;
  /** A still-running audit for this pair started at or after `since`. */
  findInFlightAudit(targetHandle: string, competitorHandle: string, since: Date, provider: string): Promise<StoredAudit | null>;
  /** Completed audits created at or after `since`, newest first, without their reports. */
  listCompletedAudits(since: Date): Promise<AuditSummaryRow[]>;
  logRequest(entry: AuditRequestLog): Promise<void>;
  /** Uncached audits (that hit the provider) from this IP since `since`. */
  countUncachedRequestsSince(ipHash: string, since: Date): Promise<number>;

  saveSnapshot(handle: string, source: SnapshotSource, data: AccountData, metrics: AccountMetrics): Promise<void>;
  latestSnapshot(handle: string, maxAgeMs: number): Promise<AccountSnapshot | null>;

  listTrackedAccounts(filter: { chain?: string; category?: string; curated?: boolean; active?: boolean }): Promise<TrackedAccount[]>;
  upsertTrackedAccount(a: TrackedAccount): Promise<void>;
  setTrackedActive(handles: string[], active: boolean): Promise<void>;

  /** Replaces the whole DefiLlama snapshot. */
  replaceDefiLlamaProjects(projects: DefiLlamaProject[], fetchedAt: Date): Promise<void>;
  getDefiLlamaProjects(ids: string[]): Promise<DefiLlamaProject[]>;
  /** Projects DefiLlama lists under this X handle (case-insensitive). */
  findDefiLlamaByTwitter(handle: string): Promise<DefiLlamaProject[]>;
  /** When the snapshot was taken, or null if there is none. */
  defiLlamaFetchedAt(): Promise<Date | null>;

  recordApifyUsage(e: { month: string; purpose: ApifyPurpose; rows: number; costUsd: number }): Promise<void>;
  apifySpend(month: string): Promise<Record<ApifyPurpose, number>>;
}
