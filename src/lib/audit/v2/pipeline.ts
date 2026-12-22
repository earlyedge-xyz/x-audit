import { customAlphabet } from "nanoid";
import { canSpend } from "@/lib/apify/budget";
import { AccountNotFoundError, ApifyUnavailableError, fetchAccounts } from "@/lib/apify/client";
import { AuditError, accountUnavailableError } from "@/lib/audit/errors";
import { HANDLE_RE, normalizeHandle } from "@/lib/audit/handles";
import { buildV1Report, parseHandles } from "@/lib/audit/service";
import { grokJson } from "@/lib/grok/json";
import { computeAccountMetrics } from "@/lib/metrics/account";
import type { PeerMetrics } from "@/lib/metrics/benchmark";
import { getAuditProvider, isMockMode } from "@/lib/providers";
import { getAuditRepository } from "@/lib/repositories";
import type { AuditRepository, AuditStatus, StoredAudit } from "@/lib/repositories/types";
import { checkRateLimit } from "@/lib/security/rateLimit";
import { analyse } from "./analyse";
import { assembleMeasured, BudgetExhaustedError, measure } from "./measure";
import { mockAnalyse, mockMeasure } from "./mock";
import { PIPELINE_VERSION, type AuditV2Report, type MeasuredSection } from "./schema";

const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
export const STALE_MS = 5 * 60 * 1000;
/** Keep the whole background run under Vercel's 300 s function limit. */
const RUN_BUDGET_MS = 280_000;
const newId = customAlphabet("0123456789abcdefghijkmnopqrstuvwxyz", 12);

export const MESSAGES = {
  stalled: "This audit stopped before it finished. Please run it again.",
  analysisFailed: "We measured both accounts but couldn't finish the written analysis. Retry the analysis below.",
  fetchFailed: "We couldn't read these accounts on X just now. Please try again in a minute.",
  noPosts: (h: string) =>
    `We found no original posts from @${h} in the last 30 days, so there's nothing to measure. Check the handle is spelled right and the account is public.`,
  noAccount: (h: string) => `We couldn't find any posts from @${h} on X. Check the handle is spelled right and the account is public.`,
};

/** How long a finished analysis waits for peer suggestions before the report is marked complete. */
const DISCOVERY_WAIT_MS = 45_000;

const providerName = () => (isMockMode() ? "mock-v2" : "v2");
const mockDelay = () => {
  const ms = Number(process.env.MOCK_AUDIT_DELAY_MS ?? 1500);
  return new Promise((r) => setTimeout(r, Number.isFinite(ms) && ms > 0 ? ms : 0));
};

/** Rows still running after 5 minutes were killed mid-way (e.g. function timeout): show them as failed. */
export function effectiveStatus(a: Pick<StoredAudit, "status" | "updatedAt">, now: Date): AuditStatus {
  if ((a.status === "fetching" || a.status === "measured" || a.status === "analyzing") && now.getTime() - a.updatedAt.getTime() > STALE_MS) {
    return "failed";
  }
  return a.status;
}

export function emptyReport(target: string, competitor: string): AuditV2Report {
  return {
    schemaVersion: 2,
    pipeline: "v2",
    generatedAt: new Date().toISOString(),
    targetHandle: target,
    competitorHandle: competitor,
    sample: isMockMode(),
    measured: null,
    analysis: null,
    categories: null,
    overallScore: null,
    grade: null,
    fallback: null,
    v1Report: null,
  };
}

/** Fast part of POST /api/audit: validate, cache, in-flight dedupe, rate limit, create the row. */
export async function startAudit(
  p: { targetHandle: string; competitorHandle: string; ipHash: string },
  repo: AuditRepository = getAuditRepository(),
  now = new Date(),
): Promise<{ id: string; cached: boolean; inFlight?: boolean }> {
  const { target, competitor } = parseHandles(p.targetHandle, p.competitorHandle);
  const tKey = normalizeHandle(target);
  const cKey = normalizeHandle(competitor);
  const provider = providerName();
  const log = (auditId: string | null, cached: boolean, status: "created" | "cached" | "error", overallScore: number | null = null, errorCode?: string) =>
    repo.logRequest({ auditId, targetHandle: tKey, competitorHandle: cKey, overallScore, cached, status, errorCode, ipHash: p.ipHash });

  const recent = await repo.findRecentAudit(tKey, cKey, new Date(now.getTime() - CACHE_TTL_MS), provider);
  // Reports made before the 100-point scoring are re-run rather than served again.
  const cached = recent && hasPillarScores(recent.report) ? recent : null;
  if (cached) {
    await log(cached.id, true, "cached", cached.overallScore);
    return { id: cached.id, cached: true };
  }
  const running = await repo.findInFlightAudit(tKey, cKey, new Date(now.getTime() - STALE_MS), provider);
  if (running && effectiveStatus(running, now) !== "failed") {
    // Same pair already running (e.g. a double click): reuse it and start nothing new.
    await log(running.id, true, "cached");
    return { id: running.id, cached: false, inFlight: true };
  }

  const rl = await checkRateLimit(repo, p.ipHash);
  if (!rl.allowed) {
    await log(null, true, "error", null, "RATE_LIMITED");
    throw new AuditError("RATE_LIMITED", `You've run ${rl.limit} fresh audits in the last hour. Try again later, or re-open a report you've already run.`);
  }

  const id = newId();
  await repo.createAudit({
    id,
    targetHandle: tKey,
    competitorHandle: cKey,
    overallScore: 0,
    grade: "",
    metricsMode: "exact",
    provider,
    report: emptyReport(target, competitor),
    createdAt: now,
    status: "fetching",
    stageError: null,
    updatedAt: now,
    pipeline: PIPELINE_VERSION,
  });
  await log(id, false, "created");
  return { id, cached: false };
}

/** Serialises report writes so a late write never overwrites a newer one. */
function writer(id: string, repo: AuditRepository) {
  let chain: Promise<void> = Promise.resolve();
  return (patch: Parameters<AuditRepository["updateAudit"]>[1]) => {
    chain = chain.then(() => repo.updateAudit(id, patch)).catch((err) => console.error(`[pipeline ${id}] save failed`, err));
    return chain;
  };
}

async function runFallback(id: string, report: AuditV2Report, save: ReturnType<typeof writer>) {
  try {
    const provider = getAuditProvider();
    const result = await provider.runAudit({ targetHandle: report.targetHandle, competitorHandle: report.competitorHandle });
    const v1 = buildV1Report(provider, result, report.targetHandle, report.competitorHandle);
    const next: AuditV2Report = { ...report, fallback: "grok-only", v1Report: v1, categories: v1.categories, overallScore: v1.overallScore, grade: v1.grade };
    await save({ report: next, status: "complete", overallScore: v1.overallScore, grade: v1.grade, stageError: null });
  } catch (err) {
    console.error(`[pipeline ${id}] fallback failed`, err);
    await save({ status: "failed", stageError: err instanceof AuditError ? err.message : MESSAGES.fetchFailed });
  }
}

/** Model-suggested peers when there are few curated ones. Stored uncurated and inactive (this report only). */
async function discoverPeers(measured: MeasuredSection, repo: AuditRepository, now: Date): Promise<PeerMetrics[]> {
  if (!(await canSpend(repo, "peer-discovery", 0.1, now))) return [];
  const tracked = new Set((await repo.listTrackedAccounts({})).map((a) => a.handle));
  const exclude = new Set([...tracked, normalizeHandle(measured.target.profile.handle), normalizeHandle(measured.competitor.profile.handle)]);
  const out = (await grokJson({
    system: "You suggest comparable crypto projects on X. Reply with real, currently active X handles only. If unsure, return fewer.",
    user: `Suggest up to 5 X handles of projects comparable to @${measured.target.profile.handle} (${measured.scopeLabel}). Bio: ${measured.target.profile.bio ?? "(none)"}. Do not include: ${[...exclude].slice(0, 60).join(", ")}.`,
    schemaName: "peer_suggestions",
    schema: { type: "object", properties: { handles: { type: "array", items: { type: "string" } } }, required: ["handles"], additionalProperties: false },
    timeoutMs: 30_000,
  })) as { handles?: unknown };
  const handles = (Array.isArray(out?.handles) ? out.handles : [])
    .filter((h): h is string => typeof h === "string")
    .map((h) => h.replace(/^@/, "").trim())
    .filter((h) => HANDLE_RE.test(h) && !exclude.has(h.toLowerCase()))
    .slice(0, 5);
  if (!handles.length) return [];
  const fetched = await fetchAccounts(handles, { repo, purpose: "peer-discovery", postsPerAccount: 30, repliesPerAccount: 0, maxChargeUsd: 0.1, now });
  const suggested: PeerMetrics[] = [];
  for (const [key, data] of fetched) {
    if (!data.posts.length) continue;
    const metrics = computeAccountMetrics(data, now);
    await repo.upsertTrackedAccount({
      handle: key,
      displayName: data.profile.displayName,
      chain: measured.classification.chain,
      category: measured.classification.category,
      curated: false,
      active: false,
      source: "discovered",
      addedAt: now,
    });
    await repo.saveSnapshot(key, "peer-discovery", data, metrics);
    suggested.push({ handle: data.profile.handle, displayName: data.profile.displayName, curated: false, metrics, followers: data.profile.followers });
  }
  return suggested;
}

async function runAnalysisPhase(
  id: string,
  report: AuditV2Report,
  save: ReturnType<typeof writer>,
  deadline: number,
  beforeComplete: Promise<unknown> = Promise.resolve(),
) {
  const measured = report.measured!;
  await save({ status: "analyzing", report });
  try {
    let result;
    if (isMockMode()) {
      await mockDelay();
      result = mockAnalyse(measured);
    } else {
      result = await analyse(measured, Math.max(30_000, Math.min(150_000, deadline - Date.now())));
    }
    const overallScore = report.measured?.scores?.target.total ?? report.overallScore;
    const grade = report.measured?.scores?.target.tier ?? report.grade;
    // Let suggested peers land first so the page (which stops polling at "complete") shows them.
    await Promise.race([beforeComplete, new Promise((r) => setTimeout(r, Math.max(0, Math.min(DISCOVERY_WAIT_MS, deadline - Date.now()))))]);
    report.measured = { ...report.measured!, gapSizes: [...report.measured!.gapSizes.filter((g) => g.type !== "topics"), result.topicsGap] };
    report.analysis = result.analysis;
    report.overallScore = overallScore;
    report.grade = grade;
    report.generatedAt = new Date().toISOString();
    await save({ status: "complete", report, overallScore: overallScore ?? undefined, grade: grade ?? undefined, stageError: null });
  } catch (err) {
    console.error(`[pipeline ${id}] analysis failed`, err);
    await save({ status: "failed", stageError: MESSAGES.analysisFailed, report });
  }
}

/** Background part: measure → (suggest peers ‖ analyse) → complete. Never throws. */
export async function runPipeline(id: string, repo: AuditRepository = getAuditRepository()): Promise<void> {
  const started = Date.now();
  const deadline = started + RUN_BUDGET_MS;
  const now = new Date();
  const audit = await repo.getAuditById(id).catch(() => null);
  if (!audit || audit.status !== "fetching") return;
  const report = structuredClone(audit.report) as AuditV2Report;
  const save = writer(id, repo);

  let peers: PeerMetrics[] = [];
  try {
    if (isMockMode()) {
      await mockDelay();
      report.measured = mockMeasure(report.targetHandle, report.competitorHandle, now);
    } else {
      const r = await measure(report.targetHandle, report.competitorHandle, repo, now);
      report.measured = r.measured;
      peers = r.peers;
    }
  } catch (err) {
    if (err instanceof AccountNotFoundError) {
      const isTarget = normalizeHandle(err.handle) === normalizeHandle(report.targetHandle);
      const msg = accountUnavailableError(isTarget ? report.targetHandle : report.competitorHandle, err.reason, isTarget ? "targetHandle" : "competitorHandle").message;
      await save({ status: "failed", stageError: msg });
      return;
    }
    if (err instanceof ApifyUnavailableError || err instanceof BudgetExhaustedError) {
      console.warn(`[pipeline ${id}] live metrics unavailable (${err.message}); falling back to Grok-only report`);
      await runFallback(id, report, save);
      return;
    }
    console.error(`[pipeline ${id}] measure failed`, err);
    await save({ status: "failed", stageError: MESSAGES.fetchFailed });
    return;
  }

  // Never let the model write a score for an account we have no posts for (typo, private, silent).
  const empty = (s: MeasuredSection["target"]) => s.metrics.posts30d === 0;
  const nothing = (s: MeasuredSection["target"]) => empty(s) && s.profile.followers == null && s.profile.displayName == null;
  if (empty(report.measured.target)) {
    const h = report.targetHandle;
    await save({ status: "failed", stageError: nothing(report.measured.target) ? MESSAGES.noAccount(h) : MESSAGES.noPosts(h) });
    return;
  }
  if (nothing(report.measured.competitor)) {
    await save({ status: "failed", stageError: MESSAGES.noAccount(report.competitorHandle) });
    return;
  }

  // The 100-point score comes from measured data, so it's shown before the written analysis.
  report.overallScore = report.measured.scores?.target.total ?? null;
  report.grade = report.measured.scores?.target.tier ?? null;
  await save({ status: "measured", report, overallScore: report.overallScore ?? undefined, grade: report.grade ?? undefined });

  const curatedCount = report.measured.peers.list.filter((p) => p.curated).length;
  const discovery =
    !isMockMode() && curatedCount < 5 && Date.now() - started < 60_000
      ? discoverPeers(report.measured, repo, now)
          .then(async (suggested) => {
            if (!suggested.length || !report.measured) return;
            const topics = report.measured.gapSizes.filter((g) => g.type === "topics");
            const m = report.measured;
            report.measured = assembleMeasured({
              target: m.target,
              competitor: m.competitor,
              classification: m.classification,
              scope: m.peers.scope,
              peers,
              suggested,
              peerPosts: m.peerPosts,
              fundamentals: m.fundamentals,
              affiliates: m.affiliates,
            });
            // The written analysis may already be in; keep the score the page shows in step.
            report.overallScore = report.measured.scores?.target.total ?? report.overallScore;
            report.grade = report.measured.scores?.target.tier ?? report.grade;
            report.measured.gapSizes.push(...topics);
            await save({ report });
          })
          .catch((err) => console.warn(`[pipeline ${id}] peer discovery skipped: ${(err as Error).message}`))
      : Promise.resolve();

  await runAnalysisPhase(id, report, save, deadline, discovery);
  await discovery;
}

/** Marks a failed audit with measured data as analysing again. false if it can't be retried. */
export async function beginRetry(id: string, repo: AuditRepository = getAuditRepository(), now = new Date()): Promise<boolean> {
  const a = await repo.getAuditById(id);
  if (!a || effectiveStatus(a, now) !== "failed") return false;
  const r = a.report as AuditV2Report;
  if (r.schemaVersion !== 2 || !r.measured) return false;
  await repo.updateAudit(id, { status: "analyzing", stageError: null });
  return true;
}

export async function continueAnalysis(id: string, repo: AuditRepository = getAuditRepository()): Promise<void> {
  const a = await repo.getAuditById(id).catch(() => null);
  if (!a || a.status !== "analyzing") return;
  const report = structuredClone(a.report) as AuditV2Report;
  if (!report.measured) return;
  await runAnalysisPhase(id, report, writer(id, repo), Date.now() + RUN_BUDGET_MS);
}

export async function retryAnalysis(id: string, repo: AuditRepository = getAuditRepository()): Promise<boolean> {
  if (!(await beginRetry(id, repo))) return false;
  await continueAnalysis(id, repo);
  return true;
}

function hasPillarScores(report: unknown): boolean {
  const m = (report as { measured?: { scores?: { target?: { pillars?: unknown[] } } } } | null)?.measured;
  return Array.isArray(m?.scores?.target?.pillars);
}
