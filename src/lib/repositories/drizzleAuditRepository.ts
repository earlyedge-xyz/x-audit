import "server-only";
import { and, count, desc, eq, gte } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { auditRequests, audits, type AuditRow } from "@/lib/db/schema";
import type { AuditRepository, AuditRequestLog, StoredAudit } from "./types";

function toStored(row: AuditRow): StoredAudit {
  return {
    id: row.id,
    targetHandle: row.targetHandle,
    competitorHandle: row.competitorHandle,
    overallScore: row.overallScore,
    grade: row.grade,
    metricsMode: row.metricsMode,
    provider: row.provider,
    report: row.reportJson,
    createdAt: row.createdAt,
  };
}

export class DrizzleAuditRepository implements AuditRepository {
  async createAudit(audit: StoredAudit): Promise<void> {
    const db = await getDb();
    await db.insert(audits).values({
      id: audit.id,
      targetHandle: audit.targetHandle,
      competitorHandle: audit.competitorHandle,
      overallScore: audit.overallScore,
      grade: audit.grade,
      metricsMode: audit.metricsMode,
      provider: audit.provider,
      reportJson: audit.report,
      createdAt: audit.createdAt,
    });
  }

  async getAuditById(id: string): Promise<StoredAudit | null> {
    const db = await getDb();
    const rows = await db.select().from(audits).where(eq(audits.id, id)).limit(1);
    return rows[0] ? toStored(rows[0]) : null;
  }

  async findRecentAudit(
    targetHandle: string,
    competitorHandle: string,
    since: Date,
    provider: string,
  ): Promise<StoredAudit | null> {
    const db = await getDb();
    const rows = await db
      .select()
      .from(audits)
      .where(
        and(
          eq(audits.targetHandle, targetHandle),
          eq(audits.competitorHandle, competitorHandle),
          gte(audits.createdAt, since),
          eq(audits.provider, provider),
        ),
      )
      .orderBy(desc(audits.createdAt))
      .limit(1);
    return rows[0] ? toStored(rows[0]) : null;
  }

  async logRequest(entry: AuditRequestLog): Promise<void> {
    const db = await getDb();
    await db.insert(auditRequests).values({
      auditId: entry.auditId,
      targetHandle: entry.targetHandle,
      competitorHandle: entry.competitorHandle,
      overallScore: entry.overallScore,
      cached: entry.cached,
      status: entry.status,
      errorCode: entry.errorCode ?? null,
      ipHash: entry.ipHash,
      createdAt: new Date(),
    });
  }

  async countUncachedRequestsSince(ipHash: string, since: Date): Promise<number> {
    const db = await getDb();
    const [row] = await db
      .select({ n: count() })
      .from(auditRequests)
      .where(and(eq(auditRequests.ipHash, ipHash), eq(auditRequests.cached, false), gte(auditRequests.createdAt, since)));
    return row?.n ?? 0;
  }
}
