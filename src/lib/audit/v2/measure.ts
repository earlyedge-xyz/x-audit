import { canSpend } from "@/lib/apify/budget";
import { fetchAccounts } from "@/lib/apify/client";
import { normalizeHandle } from "@/lib/audit/handles";
import { fundamentalsFor } from "@/lib/defillama/resolve";
import { cohortFor } from "@/lib/intelligence";
import { computeAccountMetrics } from "@/lib/metrics/account";
import { computeBenchmark, computeLostReach, measuredGapSizes, peerRank, type PeerMetrics } from "@/lib/metrics/benchmark";
import type { AccountData } from "@/lib/metrics/types";
import { classifyAccount } from "@/lib/peers/classify";
import { selectPeers, PEER_SNAPSHOT_MAX_AGE_MS } from "@/lib/peers/group";
import { scopeLabel } from "@/lib/peers/taxonomy";
import { clipText } from "@/lib/text";
import { computeFindings, peerQuartiles } from "@/lib/score/findings";
import { scoreAccount, type AffiliateCheck } from "@/lib/score/pillars";
import { checkAffiliates } from "./affiliates";
import type { AuditRepository } from "@/lib/repositories/types";
import type { AccountSection, Fundamentals, MeasuredSection, PeerSummary } from "./schema";

export class BudgetExhaustedError extends Error {
  constructor() {
    super("Monthly Apify audit budget used up");
    this.name = "BudgetExhaustedError";
  }
}

const SNAPSHOT_REUSE_MS = 24 * 60 * 60 * 1000;
/** Hard cap per actor run; an audit makes two runs (posts, replies). */
export const AUDIT_MAX_CHARGE_USD = 0.15;
const WINDOW_MS = 30 * 86_400_000;
const MAX_TEXT = 600;

export function toPeerSummary(p: PeerMetrics): PeerSummary {
  return {
    handle: p.handle,
    displayName: p.displayName,
    curated: p.curated,
    medianViews: p.metrics.medianViews,
    postsPerWeek: p.metrics.postsPerWeek,
    repliesPerDay: p.metrics.repliesPerDay,
    posts30d: p.metrics.posts30d,
  };
}

export const clipStored = (t: string) => clipText(t, MAX_TEXT);

/** The best and weakest reply in other accounts' conversations. */
function replyExamples(data: AccountData, from: number) {
  const self = data.profile.handle.toLowerCase();
  const ownIds = new Set(data.posts.map((p) => p.id));
  const external = data.replies
    .filter((r) => Date.parse(r.createdAt) >= from && r.views != null && r.inReplyTo !== self && !(r.conversationId && ownIds.has(r.conversationId)))
    .sort((a, b) => b.views! - a.views!);
  const picks = external.length > 1 ? [external[0], external[external.length - 1]] : external.slice(0, 1);
  return picks.map((p) => ({ ...p, text: clipStored(p.text) }));
}

export function toAccountSection(data: AccountData, now: Date): AccountSection {
  const from = now.getTime() - WINDOW_MS;
  const posts = data.posts
    .filter((p) => Date.parse(p.createdAt) >= from)
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
    .slice(0, 100)
    .map((p) => ({ ...p, text: clipStored(p.text) }));
  return {
    profile: data.profile,
    metrics: computeAccountMetrics(data, now),
    posts,
    repliesFetched: data.repliesFetched !== false,
    replyExamples: data.repliesFetched === false ? [] : replyExamples(data, from),
  };
}

/**
 * Snapshots ≤ 24 h old are reused, but only full audit fetches (peer refreshes have no replies) saved
 * with post formats and reply targets (`amplified` marks those; older snapshots would score formats wrong).
 */
async function loadAccounts(handles: string[], repo: AuditRepository, now: Date): Promise<Map<string, AccountData>> {
  const out = new Map<string, AccountData>();
  const missing: string[] = [];
  for (const h of handles) {
    const snap = await repo.latestSnapshot(h, SNAPSHOT_REUSE_MS);
    if (snap && snap.data.repliesFetched === true && snap.data.amplified !== undefined) out.set(normalizeHandle(h), { ...snap.data, profile: { ...snap.data.profile, handle: h } });
    else missing.push(h);
  }
  if (!missing.length) return out;
  if (!(await canSpend(repo, "audit", AUDIT_MAX_CHARGE_USD * 2, now))) throw new BudgetExhaustedError();
  const fetched = await fetchAccounts(missing, {
    repo,
    purpose: "audit",
    // Reposts share the per-account cap, so allow room for them on top of 100 own posts.
    postsPerAccount: 150,
    repliesPerAccount: 50,
    maxChargeUsd: AUDIT_MAX_CHARGE_USD,
    now,
    includeReposts: true,
  });
  for (const h of missing) {
    const d = fetched.get(normalizeHandle(h));
    if (!d) continue;
    const data = { ...d, profile: { ...d.profile, handle: h } };
    out.set(normalizeHandle(h), data);
    await repo.saveSnapshot(h, "audit", data, computeAccountMetrics(data, now));
  }
  return out;
}

/** Top posts of the strongest peers, for rewrites and the topic map. */
async function topPeerPosts(peers: PeerMetrics[], repo: AuditRepository) {
  const strongest = [...peers].sort((a, b) => (b.metrics.medianViews ?? 0) - (a.metrics.medianViews ?? 0)).slice(0, 5);
  const posts: MeasuredSection["peerPosts"] = [];
  for (const p of strongest) {
    const snap = await repo.latestSnapshot(p.handle, PEER_SNAPSHOT_MAX_AGE_MS);
    for (const post of (snap?.data.posts ?? []).filter((x) => x.views != null).sort((a, b) => b.views! - a.views!).slice(0, 2)) {
      posts.push({ ...post, text: clipStored(post.text), handle: p.handle });
    }
  }
  return posts.sort((a, b) => (b.views ?? 0) - (a.views ?? 0)).slice(0, 10);
}

/** Everything that comes from data rather than the model: both accounts, peers, benchmark and cost. */
export function assembleMeasured(o: {
  target: AccountSection;
  competitor: AccountSection;
  classification: MeasuredSection["classification"];
  scope: MeasuredSection["peers"]["scope"];
  peers: PeerMetrics[];
  suggested: PeerMetrics[];
  peerPosts: MeasuredSection["peerPosts"];
  fundamentals?: Fundamentals | null;
  affiliates?: { target: AffiliateCheck; competitor: AffiliateCheck } | null;
}): MeasuredSection {
  const curated = o.peers.filter((p) => p.curated);
  let benchmark: MeasuredSection["benchmark"] = computeBenchmark(curated, o.competitor.metrics, o.competitor.profile.handle);
  let benchPeers = curated;
  if (benchmark.basis !== "peers" && o.suggested.length) {
    // Suggested peers may stand in for this founder only (never for anyone else's benchmark).
    const withSuggested = [...curated, ...o.suggested.map((s) => ({ ...s, curated: true }))];
    const b = computeBenchmark(withSuggested, o.competitor.metrics, o.competitor.profile.handle);
    if (b.basis === "peers") {
      benchmark = { ...b, includesSuggested: true };
      benchPeers = withSuggested;
    }
  }
  const gapSizes = measuredGapSizes(o.target.metrics, benchPeers).filter((g) => g.type !== "replies" || o.target.repliesFetched);
  const label = scopeLabel(o.classification, o.scope);
  const quartiles = peerQuartiles(benchPeers);
  const aff = o.affiliates ?? null;
  const score = (s: AccountSection, a: AffiliateCheck | null) => scoreAccount({ profile: s.profile, metrics: s.metrics, repliesFetched: s.repliesFetched }, a);
  return {
    target: o.target,
    competitor: o.competitor,
    classification: o.classification,
    scopeLabel: label,
    peers: { scope: o.scope, list: o.peers.map(toPeerSummary), suggested: o.suggested.map(toPeerSummary) },
    peerPosts: o.peerPosts,
    benchmark,
    lostReach: computeLostReach(o.target.metrics, benchmark),
    rank: peerRank(o.target.metrics, benchPeers),
    gapSizes,
    fundamentals: o.fundamentals ?? null,
    scores: { target: score(o.target, aff?.target ?? null), competitor: score(o.competitor, aff?.competitor ?? null) },
    affiliates: aff,
    findings: computeFindings({
      metrics: o.target.metrics,
      followers: o.target.profile.followers,
      repliesFetched: o.target.repliesFetched,
      affiliates: aff?.target ?? null,
      quartiles,
      // A group chosen from DefiLlama's category isn't named here: findings also feed the AI prompt (no credit there).
      baselineReachRate: cohortFor({ handle: o.target.profile.handle, ...o.classification })?.baselines.medianReachRate,
      peersLabel: o.classification.source === "defillama" ? "peer" : label,
    }),
    peerQuartiles: quartiles,
  };
}

export async function measure(target: string, competitor: string, repo: AuditRepository, now = new Date()): Promise<{ measured: MeasuredSection; peers: PeerMetrics[] }> {
  const accounts = await loadAccounts([target, competitor], repo, now);
  const tData = accounts.get(normalizeHandle(target))!;
  const cData = accounts.get(normalizeHandle(competitor))!;
  // Affiliates are fetched while peers are picked (a separate Apify run, ~30 s).
  const affiliatesRun = checkAffiliates([tData, cData], repo, now);
  const classification = await classifyAccount(tData, repo);
  // Only the target is excluded: a competitor that is itself a curated peer counts in the benchmark.
  const { peers, scope } = await selectPeers(repo, classification, [target]);
  const [tAff, cAff] = await affiliatesRun;
  const measured = assembleMeasured({
    target: toAccountSection(tData, now),
    competitor: toAccountSection(cData, now),
    classification,
    scope,
    peers,
    suggested: [],
    peerPosts: await topPeerPosts(peers, repo),
    affiliates: { target: tAff, competitor: cAff },
  });
  measured.fundamentals = await fundamentalsFor(measured, repo);
  return { measured, peers };
}
