import type { ApifyPurpose, AuditRepository } from "@/lib/repositories/types";

/** Per delivered row on xquik/x-tweet-scraper, plus ~30% for Apify platform usage. */
const PRICE_PER_ROW_USD = 0.00015;
const PLATFORM_MARGIN = 1.3;

export function monthKey(d: Date): string {
  return d.toISOString().slice(0, 7);
}

export function estimateCostUsd(rows: number): number {
  return rows * PRICE_PER_ROW_USD * PLATFORM_MARGIN;
}

function envUsd(name: string, fallback: number): number {
  const n = Number(process.env[name]);
  return Number.isFinite(n) && n >= 0 && process.env[name] !== "" && process.env[name] !== undefined ? n : fallback;
}

export function budgetSettings() {
  return { budget: envUsd("APIFY_MONTHLY_BUDGET_USD", 5), reserve: envUsd("APIFY_REFRESH_RESERVE_USD", 2) };
}

/**
 * The weekly peer refresh may spend up to the whole monthly budget. Audits and peer discovery
 * may not touch whatever is left of the refresh reserve.
 */
export async function canSpend(repo: AuditRepository, purpose: ApifyPurpose, estimateUsd: number, now: Date): Promise<boolean> {
  const { budget, reserve } = budgetSettings();
  const s = await repo.apifySpend(monthKey(now));
  const refresh = s["peer-refresh"];
  const other = s.audit + s["peer-discovery"];
  if (purpose === "peer-refresh") return refresh + other + estimateUsd <= budget;
  const heldBack = Math.max(reserve - refresh, 0);
  return other + estimateUsd <= budget - refresh - heldBack;
}
