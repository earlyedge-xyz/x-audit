import { fetchAccounts } from "@/lib/apify/client";
import { normalizeHandle } from "@/lib/audit/handles";
import { affiliatesFor, type Affiliate as CuratedAffiliate } from "@/lib/intelligence";
import type { AccountData, ScrapedProfile } from "@/lib/metrics/types";
import type { AuditRepository } from "@/lib/repositories/types";
import type { Affiliate, AffiliateCheck } from "@/lib/score/pillars";

/** At most this many affiliates are fetched per account. */
export const MAX_AFFILIATES = 3;
const WINDOW_MS = 30 * 86_400_000;
/** Handles that appear in bios but aren't affiliates. */
const NOT_AFFILIATES = new Set(["x", "twitter", "elonmusk", "solana", "ethereum", "base", "arbitrum", "binance", "coinbase", "telegram", "discord"]);

type Candidate = Pick<Affiliate, "handle" | "source" | "role" | "note">;

/**
 * Candidate affiliates: our curated map (affiliates.json) first, then what X shows: the organisation label on the profile, then @handles in the bio
 * (sub-brands, founders). The other audited account is never its own affiliate.
 */
export function detectAffiliates(profile: ScrapedProfile, exclude: string[] = [], curated: CuratedAffiliate[] = affiliatesFor(profile.handle)): Candidate[] {
  const self = normalizeHandle(profile.handle);
  const skip = new Set([self, ...exclude.map(normalizeHandle)]);
  const out: Candidate[] = [];
  for (const c of curated) {
    const k = normalizeHandle(c.handle);
    if (!skip.has(k)) out.push({ handle: k, source: "curated", role: c.role, note: c.note });
  }
  const add = (h: string, source: Affiliate["source"]) => {
    const k = normalizeHandle(h);
    if (!/^\w{1,15}$/.test(k) || skip.has(k) || NOT_AFFILIATES.has(k) || out.some((x) => x.handle === k)) return;
    out.push({ handle: k, source });
  };
  if (profile.affiliateOf) add(profile.affiliateOf, "x-affiliate");
  for (const m of (profile.bio ?? "").matchAll(/(?:^|[^\w@/.])@(\w{1,15})\b/g)) add(m[1], "bio");
  for (const m of (profile.bio ?? "").matchAll(/(?:x|twitter)\.com\/(\w{1,15})\b/gi)) add(m[1], "bio");
  return out.slice(0, MAX_AFFILIATES);
}

/** Affiliate summary from fetched data: activity and how often it reposted or quoted the main account. */
export function summariseAffiliate(handle: string, source: Affiliate["source"], data: AccountData | undefined, main: string, now: Date): Affiliate {
  if (!data) return { handle, displayName: null, avatarUrl: null, followers: null, posts30d: null, amplifications: null, source };
  const from = now.getTime() - WINDOW_MS;
  return {
    handle: data.profile.handle || handle,
    displayName: data.profile.displayName,
    avatarUrl: data.profile.avatarUrl,
    followers: data.profile.followers,
    posts30d: data.posts.filter((p) => Date.parse(p.createdAt) >= from).length,
    amplifications: data.amplified?.[normalizeHandle(main)] ?? 0,
    source,
  };
}

/** Fetches up to 3 affiliates of each audited account in one Apify run. Never throws: failure means "not checked". */
export async function checkAffiliates(
  accounts: { profile: ScrapedProfile }[],
  repo: AuditRepository,
  now: Date,
): Promise<AffiliateCheck[]> {
  const handles = accounts.map((a) => a.profile.handle);
  const wanted = accounts.map((a) => detectAffiliates(a.profile, handles));
  const all = [...new Set(wanted.flat().map((w) => w.handle))];
  const base = (a: { profile: ScrapedProfile }) => a.profile.affiliatesCount ?? null;
  if (!all.length) return accounts.map((a) => ({ checked: true, list: [], xAffiliatesCount: base(a) }));
  try {
    const fetched = await fetchAccounts(all, {
      repo,
      purpose: "audit",
      postsPerAccount: 40,
      repliesPerAccount: 0,
      // ~7 s per account on the scraper: 6 accounts fit well inside the run limit.
      maxChargeUsd: 0.05,
      now,
      includeReposts: true,
    });
    return accounts.map((a, i) => ({
      checked: true,
      // An account that came back with nothing at all isn't shown as an affiliate.
      list: wanted[i]
        .map((w) => ({ ...summariseAffiliate(w.handle, w.source, fetched.get(w.handle), a.profile.handle, now), role: w.role, note: w.note }))
        .filter((x) => x.followers != null || (x.posts30d ?? 0) > 0),
      xAffiliatesCount: base(a),
    }));
  } catch (err) {
    console.warn(`[affiliates] lookup skipped: ${(err as Error).message}`);
    return accounts.map((a) => ({ checked: false, list: [], xAffiliatesCount: base(a) }));
  }
}
