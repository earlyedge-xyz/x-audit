import affiliatesJson from "../../../data/audit-intelligence/affiliates.json";
import calibrationJson from "../../../data/audit-intelligence/calibration.json";
import cohortsJson from "../../../data/audit-intelligence/cohorts.json";
import hooksJson from "../../../data/audit-intelligence/winning-hooks.json";
import type { z } from "zod";
import { normalizeHandle } from "@/lib/audit/handles";
import { FALLBACK_CALIBRATION } from "./fallback";
import {
  AffiliatesFileSchema,
  CalibrationFileSchema,
  CohortsFileSchema,
  GENERAL_VERTICAL,
  WinningHooksFileSchema,
  type Affiliate,
  type AffiliatesFile,
  type CalibrationFile,
  type Cohort,
  type CohortsFile,
  type HookPattern,
  type Peer,
  type WinningHooksFile,
} from "./schemas";

/**
 * Typed access to data/audit-intelligence/ (bundled at build time). Server code only: client
 * components take what they need as props, or use ./scoreTone, so the peer list isn't shipped
 * to browsers.
 */

/** A file that fails its schema is logged and replaced, so a bad merge can't take audits down. */
export function loadOrFallback<T>(name: string, schema: z.ZodType<T>, raw: unknown, fallback: T): T {
  const r = schema.safeParse(raw);
  if (r.success) return r.data;
  console.error(`[intelligence] ${name} is invalid, using the fallback: ${r.error.issues.slice(0, 3).map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")}`);
  return fallback;
}

export const cohorts: Cohort[] = loadOrFallback<CohortsFile>("cohorts.json", CohortsFileSchema, cohortsJson, { cohorts: [] }).cohorts;
const affiliates = loadOrFallback<AffiliatesFile>("affiliates.json", AffiliatesFileSchema, affiliatesJson, {});
const hooks = loadOrFallback<WinningHooksFile>("winning-hooks.json", WinningHooksFileSchema, hooksJson, { updatedAt: "1970-01-01", patterns: [] });
export const calibration: CalibrationFile = loadOrFallback<CalibrationFile>("calibration.json", CalibrationFileSchema, calibrationJson, FALLBACK_CALIBRATION);

/** Every curated peer, across cohorts. Empty only when cohorts.json is invalid. */
export const allPeers: Peer[] = cohorts.flatMap((c) => c.peers);
const peersByHandle = new Map(allPeers.map((p) => [normalizeHandle(p.handle), p]));

export function findPeer(handle: string): Peer | null {
  return peersByHandle.get(normalizeHandle(handle)) ?? null;
}

/** Peers offered as competitor suggestions on the landing page. */
export const featuredHandles = (): string[] => allPeers.filter((p) => p.featured).map((p) => p.handle);

/** The cohort holding most of `peers`, with its share of them. */
function mainCohort(list: Cohort[], match: (p: Peer) => boolean): { cohort: Cohort; share: number } | null {
  const counts = list.map((cohort) => ({ cohort, n: cohort.peers.filter(match).length }));
  const total = counts.reduce((s, c) => s + c.n, 0);
  if (!total) return null;
  const top = counts.reduce((a, b) => (b.n > a.n ? b : a));
  return { cohort: top.cohort, share: top.n / total };
}

/**
 * The cohort an account belongs to: its own if listed, else where similar peers sit. A category
 * kept in one cohort (e.g. RWA) wins over the chain; one split by chain (e.g. DEXs) follows the chain.
 */
export function cohortFor(a: { handle: string; chain: string; category: string }, list: Cohort[] = cohorts): Cohort | null {
  const key = normalizeHandle(a.handle);
  const own = list.find((c) => c.peers.some((p) => normalizeHandle(p.handle) === key));
  if (own) return own;
  if (a.category === "other") return null;
  const exact = mainCohort(list, (p) => p.chain === a.chain && p.category === a.category);
  if (exact) return exact.cohort;
  const byCategory = mainCohort(list, (p) => p.category === a.category);
  if (byCategory && byCategory.share >= 0.8) return byCategory.cohort;
  const byChain = a.chain === "other" ? null : mainCohort(list, (p) => p.chain === a.chain);
  return (byChain ?? byCategory)?.cohort ?? null;
}

/** Hook patterns for a vertical, topped up with general ones. */
export function hooksFor(vertical: string | null, limit = 6, patterns: HookPattern[] = hooks.patterns): HookPattern[] {
  return [...patterns.filter((p) => p.vertical === vertical), ...patterns.filter((p) => p.vertical === GENERAL_VERTICAL)].slice(0, limit);
}

export function affiliatesFor(handle: string): Affiliate[] {
  const key = normalizeHandle(handle);
  return Object.hasOwn(affiliates, key) ? affiliates[key].affiliates : [];
}

export type { Affiliate, AffiliateRole, Baselines, CalibrationFile, Cohort, HookPattern, Peer } from "./schemas";
