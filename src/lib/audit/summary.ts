import { gradeFor } from "@/lib/audit/scoring";
import { calibration, findPeer } from "@/lib/intelligence";
import { percentile } from "@/lib/metrics/account";
import type { AuditSummaryRow } from "@/lib/repositories/types";

export const SUMMARY_WINDOW_DAYS = 7;
const MAX_PAIRS = 100;

/**
 * Body of GET /api/internal/audit-summary. The Audit Benchmark Bot depends on this shape:
 * add fields if needed, never rename, remove or retype one.
 */
export interface AuditSummary {
  windowDays: 7;
  totalAudits: number;
  /** Audited accounts (targets and competitors, lowercase) missing from cohorts.json, most audited first. */
  unclassifiedHandles: string[];
  /** Score stats are null when there were no audits. `tiers` has every current grade. */
  scoreDistribution: { min: number | null; median: number | null; p25: number | null; p75: number | null; max: number | null; tiers: Record<string, number> };
  /** Newest first, at most 100. */
  recentPairs: { targetHandle: string; competitorHandle: string; overallScore: number; createdAt: string }[];
}

/** `rows`: completed audits in the window, newest first. */
export function summariseAudits(rows: AuditSummaryRow[]): AuditSummary {
  const scores = rows.map((r) => r.overallScore);
  const tiers = Object.fromEntries(calibration.tiers.map((t) => [t.grade, 0]));
  for (const s of scores) tiers[gradeFor(s)]++;
  const unclassified = new Map<string, number>();
  for (const h of rows.flatMap((r) => [r.targetHandle, r.competitorHandle])) {
    if (!findPeer(h)) unclassified.set(h, (unclassified.get(h) ?? 0) + 1);
  }
  return {
    windowDays: SUMMARY_WINDOW_DAYS,
    totalAudits: rows.length,
    unclassifiedHandles: [...unclassified].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([h]) => h),
    scoreDistribution: {
      min: percentile(scores, 0),
      median: percentile(scores, 0.5),
      p25: percentile(scores, 0.25),
      p75: percentile(scores, 0.75),
      max: percentile(scores, 1),
      tiers,
    },
    recentPairs: rows.slice(0, MAX_PAIRS).map((r) => ({
      targetHandle: r.targetHandle,
      competitorHandle: r.competitorHandle,
      overallScore: r.overallScore,
      createdAt: r.createdAt.toISOString(),
    })),
  };
}
