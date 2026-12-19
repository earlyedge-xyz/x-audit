import "server-only";
import { DrizzleAuditRepository } from "./drizzleAuditRepository";
import type { AuditRepository } from "./types";

let repo: AuditRepository | null = null;

/** Single place to swap storage backends (e.g. a SupabaseAuditRepository later). */
export function getAuditRepository(): AuditRepository {
  if (!repo) repo = new DrizzleAuditRepository();
  return repo;
}

export type { AuditRepository, StoredAudit, AuditRequestLog } from "./types";
