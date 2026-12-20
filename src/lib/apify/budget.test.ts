import { describe, expect, it } from "vitest";
import type { ApifyPurpose, AuditRepository } from "@/lib/repositories/types";
import { canSpend, estimateCostUsd, monthKey } from "./budget";

function repoWith(spend: Partial<Record<ApifyPurpose, number>>): AuditRepository {
  return { apifySpend: async () => ({ audit: 0, "peer-refresh": 0, "peer-discovery": 0, ...spend }) } as unknown as AuditRepository;
}
const NOW = new Date("2026-12-20T00:00:00Z");

describe("budget", () => {
  it("monthKey", () => expect(monthKey(new Date("2026-12-20"))).toBe("2026-12"));

  it("keeps the refresh reserve away from audits", async () => {
    expect(await canSpend(repoWith({ audit: 2.9 }), "audit", 0.25, NOW)).toBe(false);
    expect(await canSpend(repoWith({ audit: 2.5 }), "audit", 0.25, NOW)).toBe(true);
    expect(await canSpend(repoWith({ audit: 2.5, "peer-discovery": 0.4 }), "peer-discovery", 0.25, NOW)).toBe(false);
  });

  it("lets the refresh use the reserve", async () => {
    expect(await canSpend(repoWith({ audit: 2.9 }), "peer-refresh", 0.5, NOW)).toBe(true);
    expect(await canSpend(repoWith({ audit: 3, "peer-refresh": 1.8 }), "peer-refresh", 0.5, NOW)).toBe(false);
  });

  it("refresh spend beyond the reserve comes out of the audit share", async () => {
    expect(await canSpend(repoWith({ audit: 1.5, "peer-refresh": 3 }), "audit", 0.25, NOW)).toBe(true);
    expect(await canSpend(repoWith({ audit: 1.9, "peer-refresh": 3 }), "audit", 0.25, NOW)).toBe(false);
  });

  it("reads budget overrides from env", async () => {
    process.env.APIFY_MONTHLY_BUDGET_USD = "10";
    try {
      expect(await canSpend(repoWith({ audit: 2.9 }), "audit", 0.25, NOW)).toBe(true);
    } finally {
      delete process.env.APIFY_MONTHLY_BUDGET_USD;
    }
  });

  it("estimateCostUsd", () => expect(estimateCostUsd(1000)).toBeCloseTo(0.195, 10));
});
