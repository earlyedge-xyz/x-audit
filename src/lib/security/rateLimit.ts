import "server-only";
import type { AuditRepository } from "@/lib/repositories";

const HOUR_MS = 60 * 60 * 1000;

export function rateLimitPerHour(): number {
  const n = Number(process.env.RATE_LIMIT_PER_HOUR ?? 5);
  return Number.isFinite(n) && n > 0 ? n : 5;
}

/**
 * DB-backed limiter (works across serverless instances): counts uncached audit
 * attempts from this IP in the last hour. Cache hits are logged with cached=true
 * and are not counted.
 */
export async function checkRateLimit(repo: AuditRepository, ipHash: string): Promise<{ allowed: boolean; limit: number; used: number }> {
  const limit = rateLimitPerHour();
  const used = await repo.countUncachedRequestsSince(ipHash, new Date(Date.now() - HOUR_MS));
  return { allowed: used < limit, limit, used };
}
