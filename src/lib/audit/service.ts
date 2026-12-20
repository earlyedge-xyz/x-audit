import "server-only";
import { customAlphabet } from "nanoid";
import { getAuditProvider } from "@/lib/providers";
import { getAuditRepository, type AuditRepository } from "@/lib/repositories";
import { checkRateLimit } from "@/lib/security/rateLimit";
import { AuditError } from "./errors";
import { validateHandle } from "./handles";
import { AuditReportSchema, type AuditReport } from "./schema";
import { gradeFor, sanitizePostUrl, scoreCategories } from "./scoring";

const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const newId = customAlphabet("0123456789abcdefghijkmnopqrstuvwxyz", 12);

export interface RunAuditParams {
  targetHandle: string;
  competitorHandle: string;
  ipHash: string;
}

export interface RunAuditResult {
  id: string;
  cached: boolean;
}

export function parseHandles(rawTarget: unknown, rawCompetitor: unknown) {
  const t = validateHandle(typeof rawTarget === "string" ? rawTarget : "");
  if (!t.ok) throw new AuditError("INVALID_INPUT", `Your handle: ${t.error}`, { field: "targetHandle" });
  const c = validateHandle(typeof rawCompetitor === "string" ? rawCompetitor : "");
  if (!c.ok) throw new AuditError("INVALID_INPUT", `Competitor handle: ${c.error}`, { field: "competitorHandle" });
  if (t.handle.toLowerCase() === c.handle.toLowerCase()) {
    throw new AuditError("SAME_HANDLE", "Pick a competitor that isn't your own account.", { field: "competitorHandle" });
  }
  return { target: t.handle, competitor: c.handle };
}

/** Full audit pipeline: cache → rate limit → provider → validate → persist → log. */
export async function runAudit(params: RunAuditParams, repo: AuditRepository = getAuditRepository()): Promise<RunAuditResult> {
  const { target, competitor } = parseHandles(params.targetHandle, params.competitorHandle);
  const targetKey = target.toLowerCase();
  const competitorKey = competitor.toLowerCase();

  const provider = getAuditProvider();

  // 1. 24h cache — cache hits are free and don't count toward the rate limit.
  const cached = await repo.findRecentAudit(
    targetKey,
    competitorKey,
    new Date(Date.now() - CACHE_TTL_MS),
    provider.name,
  );
  if (cached) {
    await repo.logRequest({
      auditId: cached.id,
      targetHandle: targetKey,
      competitorHandle: competitorKey,
      overallScore: cached.overallScore,
      cached: true,
      status: "cached",
      ipHash: params.ipHash,
    });
    return { id: cached.id, cached: true };
  }

  // 2. Per-IP rate limit for uncached audits.
  const rl = await checkRateLimit(repo, params.ipHash);
  if (!rl.allowed) {
    throw new AuditError(
      "RATE_LIMITED",
      `You've run ${rl.limit} fresh audits in the last hour. Try again later — or re-open a report you've already run.`,
    );
  }

  // 3. Provider call.
  try {
    const result = await provider.runAudit({ targetHandle: target, competitorHandle: competitor });
    const { categories, overallScore } = scoreCategories(result.audit.categories);

    const report: AuditReport = AuditReportSchema.parse({
      ...result.audit,
      // Always show the handles the user typed (models sometimes return them with an extra "@").
      target: { ...result.audit.target, handle: target },
      competitor: { ...result.audit.competitor, handle: competitor },
      issues: result.audit.issues.map((i) => ({ ...i, postUrl: sanitizePostUrl(i.postUrl) })),
      categories,
      overallScore,
      grade: gradeFor(overallScore),
      schemaVersion: 1,
      metricsMode: provider.mode,
      provider: provider.name,
      model: result.model,
      generatedAt: new Date().toISOString(),
      exactMetrics: provider.mode === "exact" ? result.exactMetrics : null,
      sources: result.sources,
      verification: result.verification ?? null,
    });

    const id = newId();
    await repo.createAudit({
      id,
      targetHandle: targetKey,
      competitorHandle: competitorKey,
      overallScore: report.overallScore,
      grade: report.grade,
      metricsMode: report.metricsMode,
      provider: report.provider,
      report,
      createdAt: new Date(),
      status: "complete",
      stageError: null,
      updatedAt: new Date(),
      pipeline: "v1",
    });
    await repo.logRequest({
      auditId: id,
      targetHandle: targetKey,
      competitorHandle: competitorKey,
      overallScore: report.overallScore,
      cached: false,
      status: "created",
      ipHash: params.ipHash,
    });
    return { id, cached: false };
  } catch (err) {
    // Failed provider attempts still cost credits, so they count toward the limit.
    await repo
      .logRequest({
        auditId: null,
        targetHandle: targetKey,
        competitorHandle: competitorKey,
        overallScore: null,
        cached: false,
        status: "error",
        errorCode: err instanceof AuditError ? err.code : "UNKNOWN",
        ipHash: params.ipHash,
      })
      .catch((logErr) => console.error("[audit] failed to log error request", logErr));
    if (err instanceof AuditError) throw err;
    console.error("[audit] unexpected error", err);
    throw new AuditError("PROVIDER_ERROR", "Something went wrong building your report. Please try again.", { cause: err });
  }
}
