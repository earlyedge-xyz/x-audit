import { normalizeHandle } from "@/lib/audit/handles";
import { affiliatesFor, type Affiliate, type AffiliateRole } from ".";

export interface MergedAffiliate {
  handle: string;
  /** null when only seen in the bio: we know it's mentioned, not what it is. */
  role: AffiliateRole | null;
  note: string | null;
  inBio: boolean;
}

/** @handles mentioned in a bio (not emails or URL paths), without the account itself. */
export function bioHandles(bio: string | null, self: string): string[] {
  const found = new Map<string, string>();
  for (const m of (bio ?? "").matchAll(/(?<![\w@./])@([A-Za-z0-9_]{1,15})(?![A-Za-z0-9_])/g)) {
    const key = normalizeHandle(m[1]);
    if (key !== normalizeHandle(self) && !found.has(key)) found.set(key, m[1]);
  }
  return [...found.values()];
}

/** Curated affiliates first, then accounts only the bio mentions. */
export function mergeAffiliates(handle: string, bio: string | null, curated: Affiliate[] = affiliatesFor(handle)): MergedAffiliate[] {
  const mentioned = new Map(bioHandles(bio, handle).map((h) => [normalizeHandle(h), h]));
  const known = curated.map((a) => ({ handle: a.handle, role: a.role, note: a.note ?? null, inBio: mentioned.delete(normalizeHandle(a.handle)) }));
  return [...known, ...[...mentioned.values()].map((h) => ({ handle: h, role: null, note: null, inBio: true }))];
}
