import "server-only";
import { AuditError, accountUnavailableError } from "@/lib/audit/errors";
import {
  ProviderAuditSchema,
  providerAuditJsonSchema,
  type ProviderAudit,
  type Verification,
} from "@/lib/audit/schema";
import { SYSTEM_PROMPT, buildUserPrompt } from "./prompt";
import type { AuditDataProvider, AuditRequestInput, ProviderResult } from "./types";

type ResponsesApiOutput = {
  output_text?: string;
  output?: Array<{
    type?: string;
    name?: string;
    call_id?: string;
    content?: Array<{ type?: string; text?: string; annotations?: Array<{ type?: string; url?: string }> }>;
  }>;
  citations?: unknown;
  usage?: { server_side_tool_usage_details?: Record<string, unknown> };
  server_side_tool_usage?: Record<string, unknown>;
  error?: { message?: string } | string;
};

class MalformedOutputError extends Error {}

/** Whole-audit time budget, kept under the API route's 300s maxDuration. */
const TOTAL_BUDGET_MS = 285_000;
/** Don't start a retry with less time than this left. */
const MIN_RETRY_MS = 90_000;
type RetryReason = null | "malformed" | "no_search";
type CallResult = { audit: ProviderAudit; sources: string[]; stats: SearchStats };

export function extractOutputText(data: ResponsesApiOutput): string {
  if (typeof data.output_text === "string" && data.output_text.trim()) return data.output_text;
  const parts: string[] = [];
  for (const item of data.output ?? []) {
    if (item.type !== "message") continue;
    for (const c of item.content ?? []) {
      if (c.type === "output_text" && typeof c.text === "string") parts.push(c.text);
    }
  }
  return parts.join("");
}

function extractSources(data: ResponsesApiOutput): string[] {
  const urls = new Set<string>();
  if (Array.isArray(data.citations)) {
    for (const c of data.citations) {
      if (typeof c === "string") urls.add(c);
      else if (c && typeof c === "object" && "url" in c && typeof (c as { url: unknown }).url === "string") {
        urls.add((c as { url: string }).url);
      }
    }
  }
  for (const item of data.output ?? []) {
    for (const c of item.content ?? []) {
      for (const a of c.annotations ?? []) if (a.url) urls.add(a.url);
    }
  }
  return [...urls].slice(0, 300);
}

export type SearchStats = {
  /** X searches the model actually ran (0 means it answered from memory). */
  searchCalls: number;
  /** Profiles fetched via x_user_search. */
  usersFetched: number;
  /** IDs of every X post the model fetched, from citations. */
  citedPostIds: Set<string>;
};

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
const STATUS_ID_RE = /(?:x|twitter)\.com\/[^/]+\/status\/(\d+)/;

/**
 * Reads what the model really fetched. Several signals are combined (usage counts, tool-call
 * output items, citations) so a change in one response field doesn't hide real searches.
 */
export function extractSearchStats(data: ResponsesApiOutput, sources: string[]): SearchStats {
  const details = data.usage?.server_side_tool_usage_details ?? {};
  const calls = (data.output ?? []).filter(
    (o) => o.type === "custom_tool_call" && ((o.call_id ?? "").startsWith("xs_") || (o.name ?? "").startsWith("x_")),
  );
  const citedPostIds = new Set<string>();
  let userCitations = 0;
  for (const url of sources) {
    const m = STATUS_ID_RE.exec(url);
    if (m) citedPostIds.add(m[1]);
    else if (/x\.com\/i\/user\//.test(url)) userCitations++;
  }
  const searchCalls = Math.max(
    num(details.x_search_calls),
    num(data.server_side_tool_usage?.SERVER_SIDE_TOOL_X_SEARCH),
    calls.length,
    citedPostIds.size > 0 || userCitations > 0 ? 1 : 0,
  );
  const usersFetched = Math.max(
    num(details.x_users_fetched),
    calls.filter((c) => c.name === "x_user_search").length,
    userCitations,
  );
  return { searchCalls, usersFetched, citedPostIds };
}

/**
 * Keeps only what the search results back up: post links must point at a post the model
 * actually fetched, and bios/follower counts are dropped if no profile was fetched.
 */
export function verifyAudit(audit: ProviderAudit, stats: SearchStats): { audit: ProviderAudit; verification: Verification } {
  const profilesVerified = stats.usersFetched > 0;
  let linkedIssues = 0;
  let removedLinks = 0;
  const issues = audit.issues.map((issue) => {
    if (!issue.postUrl) return issue;
    const id = STATUS_ID_RE.exec(issue.postUrl)?.[1];
    if (id && stats.citedPostIds.has(id)) {
      linkedIssues++;
      return issue;
    }
    removedLinks++;
    return { ...issue, postUrl: null };
  });
  const blank = (p: ProviderAudit["target"]): ProviderAudit["target"] =>
    profilesVerified ? p : { ...p, bio: null, followersApprox: null };
  return {
    audit: { ...audit, issues, target: blank(audit.target), competitor: blank(audit.competitor) },
    verification: { xSearchCalls: stats.searchCalls, profilesVerified, linkedIssues, removedLinks },
  };
}

/** Tolerates code fences / stray prose around the JSON object. */
export function parseAuditJson(text: string): ProviderAudit {
  let candidate = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "");
  const start = candidate.indexOf("{");
  const end = candidate.lastIndexOf("}");
  if (start === -1 || end <= start) throw new MalformedOutputError("No JSON object in model output");
  candidate = candidate.slice(start, end + 1);
  let json: unknown;
  try {
    json = JSON.parse(candidate);
  } catch (e) {
    throw new MalformedOutputError(`Invalid JSON: ${(e as Error).message}`);
  }
  const parsed = ProviderAuditSchema.safeParse(json);
  if (!parsed.success) {
    throw new MalformedOutputError(`Schema mismatch: ${parsed.error.issues.slice(0, 5).map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")}`);
  }
  return parsed.data;
}

export class GrokXSearchProvider implements AuditDataProvider {
  /** Bump the suffix when report quality rules change: the 24h cache only reuses same-name reports. */
  readonly name = "grok-x-search-v3";
  readonly mode = "qualitative" as const;

  constructor(
    private readonly opts: {
      apiKey: string;
      model?: string;
      baseUrl?: string;
      lookbackDays?: number;
      timeoutMs?: number;
      /** grok-4.7 defaults to "high", which with x_search can exceed the 300s function limit. */
      reasoningEffort?: string;
      /** Caps tool-calling rounds so research finishes inside the time budget. */
      maxTurns?: number;
    },
  ) {}

  private get model() {
    return this.opts.model || "grok-4.7";
  }

  async runAudit(input: AuditRequestInput): Promise<ProviderResult> {
    let lastError: unknown;
    let retryReason: RetryReason = null;
    const startedAt = Date.now();
    const remaining = () => TOTAL_BUDGET_MS - (Date.now() - startedAt);

    // One retry, on malformed output or when the model answered without searching X.
    for (let attempt = 1; attempt <= 2; attempt++) {
      if (attempt > 1 && remaining() < MIN_RETRY_MS) break;
      try {
        const timeoutMs = Math.min(this.opts.timeoutMs ?? TOTAL_BUDGET_MS, remaining() - 3_000);
        const result = await this.callOnce(input, retryReason, timeoutMs);
        if (result.stats.searchCalls === 0) {
          // Never publish a report the model wrote from memory: it gets bios, numbers and posts wrong.
          lastError = new Error("model did not call x_search");
          console.warn(`[grok] no x_search calls on attempt ${attempt}`);
          retryReason = "no_search";
          continue;
        }
        return this.finish(input, result);
      } catch (err) {
        lastError = err;
        if (err instanceof MalformedOutputError) {
          console.warn(`[grok] malformed output on attempt ${attempt}: ${err.message}`);
          retryReason = "malformed";
          continue;
        }
        throw err;
      }
    }
    console.error("[grok] giving up after retry", lastError);
    throw new AuditError(
      "PROVIDER_ERROR",
      retryReason === "no_search"
        ? "We couldn't read live X data for these accounts just now. Please try again in a minute."
        : "We couldn't build a clean report this time. Please try again in a minute.",
      { cause: lastError },
    );
  }

  private finish(input: AuditRequestInput, { audit: raw, sources, stats }: CallResult): ProviderResult {
    const { audit, verification } = verifyAudit(raw, stats);
    if (audit.target.status !== "active") {
      throw accountUnavailableError(input.targetHandle, audit.target.status, "targetHandle");
    }
    if (audit.competitor.status !== "active") {
      throw accountUnavailableError(input.competitorHandle, audit.competitor.status, "competitorHandle");
    }
    return { audit, exactMetrics: null, sources, model: this.model, verification };
  }

  private async callOnce(input: AuditRequestInput, retryReason: RetryReason, timeoutMs: number): Promise<CallResult> {
    const lookbackDays = this.opts.lookbackDays ?? 30;
    const fromDate = new Date(Date.now() - lookbackDays * 86_400_000).toISOString().slice(0, 10);
    const baseUrl = (this.opts.baseUrl || "https://api.x.ai/v1").replace(/\/$/, "");

    // No strict `text.format`: combined with x_search it made the model answer without searching.
    // The schema goes in the prompt instead; parseAuditJson validates and we retry once if needed.
    const userPrompt =
      buildUserPrompt(input, lookbackDays) +
      `\n\nAfter researching, reply with ONLY one JSON object (no prose, no code fences) matching this JSON Schema:\n${JSON.stringify(providerAuditJsonSchema())}` +
      (retryReason === "malformed"
        ? "\n\nIMPORTANT: Your previous answer was not valid JSON for the schema. Return ONLY the JSON object."
        : retryReason === "no_search"
          ? "\n\nIMPORTANT: Your previous answer did not use x_search at all. You MUST call x_user_search for both handles and fetch their recent posts before answering. Do not answer from memory."
          : "");

    const body = {
      model: this.model,
      input: [
        { role: "system", content: SYSTEM_PROMPT },
        { role: "user", content: userPrompt },
      ],
      tools: [
        {
          type: "x_search",
          allowed_x_handles: [input.targetHandle, input.competitorHandle],
          from_date: fromDate,
        },
      ],
      include: ["no_inline_citations"],
      reasoning: { effort: this.opts.reasoningEffort || "low" },
      max_turns: this.opts.maxTurns ?? 8,
    };

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    let res: Response;
    try {
      res = await fetch(`${baseUrl}/responses`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${this.opts.apiKey}` },
        body: JSON.stringify(body),
        signal: controller.signal,
        cache: "no-store",
      });
    } catch (err) {
      const aborted = (err as Error).name === "AbortError";
      console.error(`[grok] request ${aborted ? `timed out after ${timeoutMs}ms` : "failed"}: ${(err as Error).message}`);
      throw new AuditError(
        "PROVIDER_ERROR",
        aborted ? "The audit took too long. Please try again." : "Couldn't reach the audit engine. Please try again.",
        { cause: err },
      );
    } finally {
      clearTimeout(timer);
    }

    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      console.error(`[grok] HTTP ${res.status}: ${detail.slice(0, 500)}`);
      if (res.status === 429) {
        throw new AuditError("PROVIDER_ERROR", "The audit engine is busy right now. Please try again in a minute.");
      }
      throw new AuditError("PROVIDER_ERROR", "The audit engine returned an error. Please try again shortly.");
    }

    const data = (await res.json()) as ResponsesApiOutput;
    const text = extractOutputText(data);
    if (!text) throw new MalformedOutputError("Empty model output");
    const sources = extractSources(data);
    const stats = extractSearchStats(data, sources);
    console.info(
      `[grok] searches=${stats.searchCalls} profiles=${stats.usersFetched} citedPosts=${stats.citedPostIds.size}`,
    );
    if (stats.searchCalls === 0) {
      // Shape only (no content): helps diagnose why the model skipped x_search.
      const d = data as Record<string, unknown>;
      console.warn(
        "[grok] no-search response shape",
        JSON.stringify({
          model: d.model,
          keys: Object.keys(d),
          outputTypes: (data.output ?? []).map((o) => `${o.type}:${o.name ?? ""}`),
          usage: d.usage,
          serverSideToolUsage: d.server_side_tool_usage,
          citations: Array.isArray(data.citations) ? data.citations.length : typeof data.citations,
        }),
      );
    }
    return { audit: parseAuditJson(text), sources, stats };
  }
}
