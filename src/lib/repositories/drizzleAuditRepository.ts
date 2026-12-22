import "server-only";
import { and, count, desc, eq, gte, inArray, sum, type SQL } from "drizzle-orm";
import { normalizeHandle } from "@/lib/audit/handles";
import { getDb } from "@/lib/db/client";
import { accountSnapshots, apifyUsage, auditRequests, audits, defillamaProjects, trackedAccounts, type AuditRow } from "@/lib/db/schema";
import type { DefiLlamaProject } from "@/lib/defillama/aggregate";
import { isCategory, isChain } from "@/lib/peers/taxonomy";
import type { AccountData, AccountMetrics } from "@/lib/metrics/types";
import {
  APIFY_PURPOSES,
  type AccountSnapshot,
  type ApifyPurpose,
  type AuditPatch,
  type AuditRepository,
  type AuditRequestLog,
  type AuditSummaryRow,
  type SnapshotSource,
  type StoredAudit,
  type TrackedAccount,
} from "./types";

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
    status: row.status,
    stageError: row.stageError,
    updatedAt: row.updatedAt.getTime() > 0 ? row.updatedAt : row.createdAt,
    pipeline: row.pipeline,
  };
}

const key = normalizeHandle;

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
      status: audit.status,
      stageError: audit.stageError,
      updatedAt: audit.updatedAt,
      pipeline: audit.pipeline,
    });
  }

  async getAuditById(id: string): Promise<StoredAudit | null> {
    const db = await getDb();
    const rows = await db.select().from(audits).where(eq(audits.id, id)).limit(1);
    return rows[0] ? toStored(rows[0]) : null;
  }

  async updateAudit(id: string, patch: AuditPatch): Promise<void> {
    const db = await getDb();
    await db
      .update(audits)
      .set({
        ...(patch.overallScore !== undefined && { overallScore: patch.overallScore }),
        ...(patch.grade !== undefined && { grade: patch.grade }),
        ...(patch.report !== undefined && { reportJson: patch.report }),
        ...(patch.status !== undefined && { status: patch.status }),
        ...(patch.stageError !== undefined && { stageError: patch.stageError }),
        updatedAt: new Date(),
      })
      .where(eq(audits.id, id));
  }

  private async findPairAudit(targetHandle: string, competitorHandle: string, since: Date, provider: string, status: SQL) {
    const db = await getDb();
    const rows = await db
      .select()
      .from(audits)
      .where(
        and(
          eq(audits.targetHandle, key(targetHandle)),
          eq(audits.competitorHandle, key(competitorHandle)),
          gte(audits.createdAt, since),
          eq(audits.provider, provider),
          status,
        ),
      )
      .orderBy(desc(audits.createdAt))
      .limit(1);
    return rows[0] ? toStored(rows[0]) : null;
  }

  findRecentAudit(targetHandle: string, competitorHandle: string, since: Date, provider: string) {
    return this.findPairAudit(targetHandle, competitorHandle, since, provider, eq(audits.status, "complete"));
  }

  findInFlightAudit(targetHandle: string, competitorHandle: string, since: Date, provider: string) {
    return this.findPairAudit(targetHandle, competitorHandle, since, provider, inArray(audits.status, ["fetching", "measured", "analyzing"]));
  }

  async listCompletedAudits(since: Date): Promise<AuditSummaryRow[]> {
    const db = await getDb();
    return db
      .select({
        targetHandle: audits.targetHandle,
        competitorHandle: audits.competitorHandle,
        overallScore: audits.overallScore,
        grade: audits.grade,
        provider: audits.provider,
        createdAt: audits.createdAt,
      })
      .from(audits)
      .where(and(eq(audits.status, "complete"), gte(audits.createdAt, since)))
      .orderBy(desc(audits.createdAt));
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

  async saveSnapshot(handle: string, source: SnapshotSource, data: AccountData, metrics: AccountMetrics): Promise<void> {
    const db = await getDb();
    await db.insert(accountSnapshots).values({ handle: key(handle), fetchedAt: new Date(), source, dataJson: data, metricsJson: metrics });
  }

  async latestSnapshot(handle: string, maxAgeMs: number): Promise<AccountSnapshot | null> {
    const db = await getDb();
    const rows = await db
      .select()
      .from(accountSnapshots)
      .where(and(eq(accountSnapshots.handle, key(handle)), gte(accountSnapshots.fetchedAt, new Date(Date.now() - maxAgeMs))))
      .orderBy(desc(accountSnapshots.fetchedAt), desc(accountSnapshots.id))
      .limit(1);
    const r = rows[0];
    return r ? { data: r.dataJson, metrics: r.metricsJson, fetchedAt: r.fetchedAt } : null;
  }

  async listTrackedAccounts(filter: { chain?: string; category?: string; curated?: boolean; active?: boolean }): Promise<TrackedAccount[]> {
    const db = await getDb();
    const conds: SQL[] = [];
    if (filter.chain !== undefined) conds.push(eq(trackedAccounts.chain, filter.chain));
    if (filter.category !== undefined) conds.push(eq(trackedAccounts.category, filter.category));
    if (filter.curated !== undefined) conds.push(eq(trackedAccounts.curated, filter.curated));
    if (filter.active !== undefined) conds.push(eq(trackedAccounts.active, filter.active));
    const rows = await db.select().from(trackedAccounts).where(conds.length ? and(...conds) : undefined).orderBy(trackedAccounts.handle);
    return rows;
  }

  async upsertTrackedAccount(a: TrackedAccount): Promise<void> {
    const db = await getDb();
    const values = { ...a, handle: key(a.handle) };
    await db
      .insert(trackedAccounts)
      .values(values)
      .onConflictDoUpdate({
        target: trackedAccounts.handle,
        set: { displayName: values.displayName, chain: values.chain, category: values.category, curated: values.curated, active: values.active, source: values.source },
      });
  }

  async setTrackedActive(handles: string[], active: boolean): Promise<void> {
    if (!handles.length) return;
    const db = await getDb();
    await db.update(trackedAccounts).set({ active }).where(inArray(trackedAccounts.handle, handles.map(key)));
  }

  async recordApifyUsage(e: { month: string; purpose: ApifyPurpose; rows: number; costUsd: number }): Promise<void> {
    const db = await getDb();
    await db.insert(apifyUsage).values({ ...e, createdAt: new Date() });
  }

  async apifySpend(month: string): Promise<Record<ApifyPurpose, number>> {
    const db = await getDb();
    const rows = await db
      .select({ purpose: apifyUsage.purpose, total: sum(apifyUsage.costUsd) })
      .from(apifyUsage)
      .where(eq(apifyUsage.month, month))
      .groupBy(apifyUsage.purpose);
    const out = Object.fromEntries(APIFY_PURPOSES.map((p) => [p, 0])) as Record<ApifyPurpose, number>;
    for (const r of rows) out[r.purpose] = Number(r.total ?? 0);
    return out;
  }

  async replaceDefiLlamaProjects(projects: DefiLlamaProject[], fetchedAt: Date): Promise<void> {
    const db = await getDb();
    const rows = projects.map((p) => ({ ...p, twitter: p.twitter?.toLowerCase() ?? null, fetchedAt }));
    await db.transaction(async (tx) => {
      await tx.delete(defillamaProjects);
      for (let i = 0; i < rows.length; i += 200) await tx.insert(defillamaProjects).values(rows.slice(i, i + 200));
    });
  }

  async getDefiLlamaProjects(ids: string[]): Promise<DefiLlamaProject[]> {
    if (!ids.length) return [];
    const db = await getDb();
    return (await db.select().from(defillamaProjects).where(inArray(defillamaProjects.id, ids))).map(toProject);
  }

  async findDefiLlamaByTwitter(handle: string): Promise<DefiLlamaProject[]> {
    const db = await getDb();
    return (await db.select().from(defillamaProjects).where(eq(defillamaProjects.twitter, handle.replace(/^@/, "").toLowerCase()))).map(toProject);
  }

  async defiLlamaFetchedAt(): Promise<Date | null> {
    const db = await getDb();
    const [r] = await db.select({ at: defillamaProjects.fetchedAt }).from(defillamaProjects).orderBy(desc(defillamaProjects.fetchedAt)).limit(1);
    return r?.at ?? null;
  }
}

function toProject(r: typeof defillamaProjects.$inferSelect): DefiLlamaProject {
  return {
    id: r.id,
    parentId: r.parentId,
    name: r.name,
    slug: r.slug,
    twitter: r.twitter,
    url: r.url,
    llamaCategory: r.llamaCategory,
    category: isCategory(r.category) ? r.category : null,
    chain: isChain(r.chain) ? r.chain : "other",
    tvl: r.tvl,
  };
}
