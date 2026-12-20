import type { AuditReport } from "./schema";
import type { AuditV2Report } from "./v2/schema";

/** What `audits.report_json` holds: a v1 report or a v2 (measured pipeline) report. */
export type StoredReport = AuditReport | AuditV2Report;

export function isV2Report(r: StoredReport | null | undefined): r is AuditV2Report {
  return Boolean(r && (r as { schemaVersion?: unknown }).schemaVersion === 2);
}
