import type { ExactMetrics, MetricsMode, ProviderAudit, Verification } from "@/lib/audit/schema";

export interface AuditRequestInput {
  /** Cleaned handles (no @, original casing). */
  targetHandle: string;
  competitorHandle: string;
}

export interface ProviderResult {
  /** Validated qualitative audit content. */
  audit: ProviderAudit;
  /** Populated only by providers running in "exact" mode. */
  exactMetrics: ExactMetrics | null;
  /** Source URLs the provider consulted (citations). */
  sources: string[];
  /** Model / actor identifier, for provenance. */
  model: string | null;
  /** What the provider could confirm against live data; null when not applicable (e.g. sample mode). */
  verification?: Verification | null;
}

/**
 * Every audit data source implements this. The UI and DB only depend on
 * `ProviderResult` + `mode`, so new providers plug in without schema changes.
 *
 * - "qualitative": Phase 1 — Grok reads live X via x_search and judges content.
 * - "exact":       Phase 2 — scraped tweet metrics (e.g. Apify) feed exact numbers.
 */
export interface AuditDataProvider {
  readonly name: string;
  readonly mode: MetricsMode;
  /**
   * Must throw `AuditError` (ACCOUNT_UNAVAILABLE) when an account is private,
   * suspended or not found, and `AuditError` (PROVIDER_ERROR) for upstream failures.
   */
  runAudit(input: AuditRequestInput): Promise<ProviderResult>;
}
