import { grokJson } from "@/lib/grok/json";
import { severityFor, type GapSize } from "@/lib/metrics/benchmark";
import { buildAnalysisPrompt, ANALYSIS_SYSTEM } from "./prompt";
import { AnalysisOutputSchema, analysisJsonSchema, type AnalysisSection, type MeasuredSection } from "./schema";

export const MAX_OBSERVATIONS = 2;

/**
 * Drops anything citing posts the model wasn't given. Gaps left with no posts go (except
 * observations, capped at 2); rewrites must be of the target's own posts.
 */
export function filterToKnownPostIds(a: AnalysisSection, known: Set<string>, targetIds?: Set<string>): AnalysisSection {
  const keep = (ids: string[]) => [...new Set(ids)].filter((id) => known.has(id));
  let observations = 0;
  const gaps = a.gaps
    .map((g) => ({ ...g, postIds: keep(g.postIds) }))
    .filter((g) => {
      if (g.type === "observation") return ++observations <= MAX_OBSERVATIONS;
      return g.postIds.length > 0;
    });
  const rewrites = a.rewrites
    .filter((r) => known.has(r.postId) && (!targetIds || targetIds.has(r.postId)))
    .map((r) => ({ ...r, beatenByPostId: r.beatenByPostId && known.has(r.beatenByPostId) ? r.beatenByPostId : null }));
  const topics = a.topics
    .map((t) => ({ ...t, targetPostIds: keep(t.targetPostIds), competitorPostIds: keep(t.competitorPostIds), peerPostIds: keep(t.peerPostIds) }))
    .filter((t) => t.targetPostIds.length + t.competitorPostIds.length + t.peerPostIds.length > 0);
  return { ...a, gaps, rewrites, topics };
}

/** Views on others' posts in topics the target never covers, relative to the target's monthly own-post views. */
export function topicsGapSize(topics: AnalysisSection["topics"], views: Map<string, number>, targetMonthlyViews: number): GapSize {
  if (targetMonthlyViews <= 0) return { type: "topics", shortfall: 0, severity: "low" };
  let missed = 0;
  for (const t of topics) {
    if (t.targetPostIds.length) continue;
    for (const id of [...t.competitorPostIds, ...t.peerPostIds]) missed += views.get(id) ?? 0;
  }
  const shortfall = Math.min(1, missed / targetMonthlyViews);
  return { type: "topics", shortfall, severity: severityFor(shortfall) };
}

export function postIndex(m: MeasuredSection) {
  const all = [...m.target.posts, ...m.competitor.posts, ...m.peerPosts];
  return {
    known: new Set(all.map((p) => p.id)),
    targetIds: new Set(m.target.posts.map((p) => p.id)),
    views: new Map(all.filter((p) => p.views != null).map((p) => [p.id, p.views as number])),
    targetMonthlyViews: m.target.posts.reduce((s, p) => s + (p.views ?? 0), 0),
  };
}

/** Grok interprets the measured posts (no X search). One retry when the answer doesn't fit the schema. */
export async function analyse(m: MeasuredSection, timeoutMs = 150_000): Promise<{ analysis: AnalysisSection; topicsGap: GapSize }> {
  const started = Date.now();
  const user = buildAnalysisPrompt(m);
  let lastError: unknown;
  for (let attempt = 1; attempt <= 2; attempt++) {
    const left = timeoutMs - (Date.now() - started);
    if (attempt > 1 && left < 45_000) break;
    try {
      const raw = await grokJson({
        system: ANALYSIS_SYSTEM,
        user: attempt === 1 ? user : `${user}\n\nIMPORTANT: your previous answer did not match the required JSON shape. Follow it exactly.`,
        schemaName: "analysis",
        schema: analysisJsonSchema(),
        timeoutMs: left,
      });
      const parsed = AnalysisOutputSchema.safeParse(raw);
      if (!parsed.success) {
        lastError = new Error(`analysis schema mismatch: ${parsed.error.issues.slice(0, 3).map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")}`);
        console.warn(`[analyse] attempt ${attempt}: ${(lastError as Error).message}`);
        continue;
      }
      const idx = postIndex(m);
      const analysis = filterToKnownPostIds(parsed.data, idx.known, idx.targetIds);
      return { analysis, topicsGap: topicsGapSize(analysis.topics, idx.views, idx.targetMonthlyViews) };
    } catch (err) {
      lastError = err;
      console.warn(`[analyse] attempt ${attempt} failed: ${(err as Error).message}`);
    }
  }
  throw lastError instanceof Error ? lastError : new Error("analysis failed");
}
