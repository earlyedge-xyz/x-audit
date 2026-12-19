import "server-only";
import { AuditError, accountUnavailableError } from "@/lib/audit/errors";
import { ProviderAuditSchema, providerAuditJsonSchema, type ProviderAudit } from "@/lib/audit/schema";
import { SYSTEM_PROMPT, buildUserPrompt } from "./prompt";
import type { AuditDataProvider, AuditRequestInput, ProviderResult } from "./types";

type ResponsesApiOutput = {
  output_text?: string;
  output?: Array<{
    type?: string;
    content?: Array<{ type?: string; text?: string; annotations?: Array<{ type?: string; url?: string }> }>;
  }>;
  citations?: unknown;
  error?: { message?: string } | string;
};

class MalformedOutputError extends Error {}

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
  return [...urls].slice(0, 50);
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
  readonly name = "grok-x-search";
  readonly mode = "qualitative" as const;

  constructor(
    private readonly opts: {
      apiKey: string;
      model?: string;
      baseUrl?: string;
      lookbackDays?: number;
      timeoutMs?: number;
    },
  ) {}

  private get model() {
    return this.opts.model || "grok-4.7";
  }

  async runAudit(input: AuditRequestInput): Promise<ProviderResult> {
    let lastError: unknown;
    // One retry on malformed / schema-invalid output.
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        const { audit, sources } = await this.callOnce(input, attempt);
        if (audit.target.status !== "active") {
          throw accountUnavailableError(input.targetHandle, audit.target.status, "targetHandle");
        }
        if (audit.competitor.status !== "active") {
          throw accountUnavailableError(input.competitorHandle, audit.competitor.status, "competitorHandle");
        }
        return { audit, exactMetrics: null, sources, model: this.model };
      } catch (err) {
        lastError = err;
        if (err instanceof MalformedOutputError) {
          console.warn(`[grok] malformed output on attempt ${attempt}: ${err.message}`);
          continue;
        }
        throw err;
      }
    }
    console.error("[grok] giving up after retry", lastError);
    throw new AuditError("PROVIDER_ERROR", "We couldn't build a clean report this time. Please try again in a minute.", {
      cause: lastError,
    });
  }

  private async callOnce(input: AuditRequestInput, attempt: number) {
    const lookbackDays = this.opts.lookbackDays ?? 30;
    const fromDate = new Date(Date.now() - lookbackDays * 86_400_000).toISOString().slice(0, 10);
    const baseUrl = (this.opts.baseUrl || "https://api.x.ai/v1").replace(/\/$/, "");

    const userPrompt =
      buildUserPrompt(input, lookbackDays) +
      (attempt > 1 ? "\n\nIMPORTANT: Your previous answer was not valid JSON for the schema. Return ONLY the JSON object." : "");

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
      text: {
        format: {
          type: "json_schema",
          name: "x_account_audit",
          schema: providerAuditJsonSchema(),
          strict: true,
        },
      },
      include: ["no_inline_citations"],
    };

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.opts.timeoutMs ?? 150_000);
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
    return { audit: parseAuditJson(text), sources: extractSources(data) };
  }
}
