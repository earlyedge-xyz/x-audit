import { normalizeHandle } from "@/lib/audit/handles";
import type { DefiLlamaProject } from "@/lib/defillama/aggregate";
import type { AccountData, AccountMetrics } from "@/lib/metrics/types";
import {
  APIFY_PURPOSES,
  type AccountSnapshot,
  type ApifyPurpose,
  type AuditPatch,
  type AuditRepository,
  type AuditRequestLog,
  type SnapshotSource,
  type StoredAudit,
  type TrackedAccount,
} from "@/lib/repositories/types";

/** In-memory AuditRepository for unit tests. */
export class MemoryRepo implements AuditRepository {
  audits = new Map<string, StoredAudit>();
  requests: (AuditRequestLog & { createdAt: Date })[] = [];
  snapshots: { handle: string; source: SnapshotSource; data: AccountData; metrics: AccountMetrics; fetchedAt: Date }[] = [];
  tracked = new Map<string, TrackedAccount>();
  usage: { month: string; purpose: ApifyPurpose; rows: number; costUsd: number }[] = [];
  statusLog: string[] = [];
  llama: { projects: DefiLlamaProject[]; fetchedAt: Date | null } = { projects: [], fetchedAt: null };

  async createAudit(a: StoredAudit) {
    this.audits.set(a.id, structuredClone(a));
    this.statusLog.push(a.status);
  }
  async getAuditById(id: string) {
    const a = this.audits.get(id);
    return a ? structuredClone(a) : null;
  }
  async updateAudit(id: string, patch: AuditPatch) {
    const a = this.audits.get(id);
    if (!a) return;
    Object.assign(a, Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined)), { updatedAt: new Date() });
    if (patch.status) this.statusLog.push(patch.status);
  }
  private find(t: string, c: string, since: Date, provider: string, ok: (s: StoredAudit["status"]) => boolean) {
    const rows = [...this.audits.values()]
      .filter((a) => a.targetHandle === normalizeHandle(t) && a.competitorHandle === normalizeHandle(c) && a.createdAt >= since && a.provider === provider && ok(a.status))
      .sort((x, y) => y.createdAt.getTime() - x.createdAt.getTime());
    return rows[0] ? structuredClone(rows[0]) : null;
  }
  async findRecentAudit(t: string, c: string, since: Date, provider: string) {
    return this.find(t, c, since, provider, (s) => s === "complete");
  }
  async findInFlightAudit(t: string, c: string, since: Date, provider: string) {
    return this.find(t, c, since, provider, (s) => s === "fetching" || s === "measured" || s === "analyzing");
  }
  async listCompletedAudits(since: Date) {
    return [...this.audits.values()]
      .filter((a) => a.status === "complete" && a.createdAt >= since)
      .sort((x, y) => y.createdAt.getTime() - x.createdAt.getTime())
      .map(({ targetHandle, competitorHandle, overallScore, grade, provider, createdAt }) => ({ targetHandle, competitorHandle, overallScore, grade, provider, createdAt }));
  }
  async logRequest(e: AuditRequestLog) {
    this.requests.push({ ...e, createdAt: new Date() });
  }
  async countUncachedRequestsSince(ipHash: string, since: Date) {
    return this.requests.filter((r) => r.ipHash === ipHash && !r.cached && r.createdAt >= since).length;
  }
  async saveSnapshot(handle: string, source: SnapshotSource, data: AccountData, metrics: AccountMetrics) {
    this.snapshots.push({ handle: normalizeHandle(handle), source, data, metrics, fetchedAt: new Date() });
  }
  async latestSnapshot(handle: string, maxAgeMs: number): Promise<AccountSnapshot | null> {
    const since = Date.now() - maxAgeMs;
    const s = this.snapshots.filter((x) => x.handle === normalizeHandle(handle) && x.fetchedAt.getTime() >= since).at(-1);
    return s ? { data: s.data, metrics: s.metrics, fetchedAt: s.fetchedAt } : null;
  }
  async listTrackedAccounts(f: { chain?: string; category?: string; curated?: boolean; active?: boolean }) {
    return [...this.tracked.values()]
      .filter((a) => (f.chain === undefined || a.chain === f.chain) && (f.category === undefined || a.category === f.category))
      .filter((a) => (f.curated === undefined || a.curated === f.curated) && (f.active === undefined || a.active === f.active))
      .sort((a, b) => a.handle.localeCompare(b.handle));
  }
  async upsertTrackedAccount(a: TrackedAccount) {
    this.tracked.set(normalizeHandle(a.handle), { ...a, handle: normalizeHandle(a.handle) });
  }
  async setTrackedActive(handles: string[], active: boolean) {
    for (const h of handles) {
      const a = this.tracked.get(normalizeHandle(h));
      if (a) a.active = active;
    }
  }
  async recordApifyUsage(e: { month: string; purpose: ApifyPurpose; rows: number; costUsd: number }) {
    this.usage.push(e);
  }
  async apifySpend(month: string) {
    const out = Object.fromEntries(APIFY_PURPOSES.map((p) => [p, 0])) as Record<ApifyPurpose, number>;
    for (const u of this.usage) if (u.month === month) out[u.purpose] += u.costUsd;
    return out;
  }

  async replaceDefiLlamaProjects(projects: DefiLlamaProject[], fetchedAt: Date) {
    this.llama = { projects: structuredClone(projects), fetchedAt };
  }
  async getDefiLlamaProjects(ids: string[]) {
    return this.llama.projects.filter((p) => ids.includes(p.id));
  }
  async findDefiLlamaByTwitter(handle: string) {
    const h = handle.replace(/^@/, "").toLowerCase();
    return this.llama.projects.filter((p) => p.twitter === h);
  }
  async defiLlamaFetchedAt() {
    return this.llama.fetchedAt;
  }
}
