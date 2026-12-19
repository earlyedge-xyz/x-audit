import { CATEGORY_DEFS, type ProviderAudit, type ScoredCategory } from "./schema";

export function gradeFor(score: number): string {
  if (score >= 95) return "A+";
  if (score >= 88) return "A";
  if (score >= 80) return "B+";
  if (score >= 72) return "B";
  if (score >= 64) return "C+";
  if (score >= 55) return "C";
  if (score >= 45) return "D";
  return "F";
}

/** Converts per-category 0–100 scores into weighted points; computes overall deterministically. */
export function scoreCategories(categories: ProviderAudit["categories"]): {
  categories: ScoredCategory[];
  overallScore: number;
} {
  const scored = CATEGORY_DEFS.map((def) => {
    const found = categories.find((c) => c.key === def.key);
    const score = Math.max(0, Math.min(100, Math.round(found?.score ?? 0)));
    return {
      key: def.key,
      label: def.label,
      weight: def.weight,
      score,
      verdict: found?.verdict ?? "No assessment returned.",
      points: Math.round((score * def.weight) / 10) / 10,
    };
  });
  const overallScore = Math.round(scored.reduce((sum, c) => sum + (c.score * c.weight) / 100, 0));
  return { categories: scored, overallScore: Math.max(0, Math.min(100, overallScore)) };
}

const POST_URL_RE = /^https:\/\/(?:www\.)?(?:x|twitter)\.com\/[A-Za-z0-9_]{1,15}\/status\/\d+/;

/** Keep only well-formed X post URLs; anything else is dropped rather than rendered. */
export function sanitizePostUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  const trimmed = url.trim().replace("://twitter.com/", "://x.com/");
  return POST_URL_RE.test(trimmed) ? trimmed : null;
}
