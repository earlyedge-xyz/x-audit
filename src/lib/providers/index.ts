import "server-only";
import { AuditError } from "@/lib/audit/errors";
import { ApifyDataProvider } from "./apify";
import { GrokXSearchProvider } from "./grok";
import { MockAuditProvider } from "./mock";
import type { AuditDataProvider } from "./types";

export function isMockMode(): boolean {
  return process.env.MOCK_AUDIT === "true" || process.env.MOCK_AUDIT === "1";
}

/** Selects the active data provider from env. */
export function getAuditProvider(): AuditDataProvider {
  if (isMockMode()) {
    const delay = Number(process.env.MOCK_AUDIT_DELAY_MS ?? 2500);
    return new MockAuditProvider(Number.isFinite(delay) ? delay : 2500);
  }

  const which = (process.env.AUDIT_PROVIDER ?? "grok").toLowerCase();
  if (which === "apify") {
    const token = process.env.APIFY_TOKEN;
    if (!token) throw new AuditError("CONFIG_ERROR", "The audit engine isn't configured yet.");
    return new ApifyDataProvider({ token });
  }

  const apiKey = process.env.XAI_API_KEY;
  if (!apiKey) {
    console.error("[providers] XAI_API_KEY is not set (and MOCK_AUDIT is off)");
    throw new AuditError("CONFIG_ERROR", "The audit engine isn't configured yet.");
  }
  const lookback = Number(process.env.AUDIT_LOOKBACK_DAYS ?? 30);
  const maxTurns = Number(process.env.XAI_MAX_TURNS ?? 8);
  return new GrokXSearchProvider({
    apiKey,
    model: process.env.XAI_MODEL,
    baseUrl: process.env.XAI_BASE_URL,
    lookbackDays: Number.isFinite(lookback) && lookback > 0 ? lookback : 30,
    reasoningEffort: process.env.XAI_REASONING_EFFORT,
    maxTurns: Number.isFinite(maxTurns) && maxTurns > 0 ? maxTurns : 8,
  });
}

export type { AuditDataProvider, ProviderResult, AuditRequestInput } from "./types";
