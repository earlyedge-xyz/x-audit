import { AuditError } from "./errors";
import { validateHandle } from "./handles";
import { AuditReportSchema, type AuditReport, type MetricsMode } from "./schema";
import { gradeFor, sanitizePostUrl, scoreCategories } from "./scoring";
import type { ProviderResult } from "@/lib/providers/types";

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

/** Turns a v1 provider result (single Grok call with live X search) into a stored v1 report. */
export function buildV1Report(
  provider: { name: string; mode: MetricsMode },
  result: ProviderResult,
  target: string,
  competitor: string,
): AuditReport {
  const { categories, overallScore } = scoreCategories(result.audit.categories);
  return AuditReportSchema.parse({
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
}
