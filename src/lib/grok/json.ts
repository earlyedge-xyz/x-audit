import "server-only";

export class GrokError extends Error {
  constructor(message: string, opts?: { cause?: unknown }) {
    super(message, opts);
    this.name = "GrokError";
  }
}

type ResponsesOutput = {
  output_text?: string;
  output?: Array<{ type?: string; content?: Array<{ type?: string; text?: string }> }>;
};

function outputText(data: ResponsesOutput): string {
  if (typeof data.output_text === "string" && data.output_text.trim()) return data.output_text;
  return (data.output ?? [])
    .filter((o) => o.type === "message")
    .flatMap((o) => o.content ?? [])
    .filter((c) => c.type === "output_text" && typeof c.text === "string")
    .map((c) => c.text)
    .join("");
}

/**
 * One Grok Responses call with no tools and a strict JSON schema. Used for classification,
 * peer discovery and analysis of measured posts (the model never searches X here).
 */
export async function grokJson(o: {
  system: string;
  user: string;
  schemaName: string;
  schema: Record<string, unknown>;
  timeoutMs: number;
  effort?: string;
}): Promise<unknown> {
  const apiKey = process.env.XAI_API_KEY;
  if (!apiKey) throw new GrokError("XAI_API_KEY is not set");
  const baseUrl = (process.env.XAI_BASE_URL || "https://api.x.ai/v1").replace(/\/$/, "");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), o.timeoutMs);
  let res: Response;
  try {
    res = await fetch(`${baseUrl}/responses`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({
        model: process.env.XAI_MODEL || "grok-4.7",
        input: [
          { role: "system", content: o.system },
          { role: "user", content: o.user },
        ],
        text: { format: { type: "json_schema", name: o.schemaName, schema: o.schema, strict: true } },
        reasoning: { effort: o.effort || process.env.XAI_REASONING_EFFORT || "low" },
        store: false,
      }),
      signal: controller.signal,
      cache: "no-store",
    });
  } catch (err) {
    clearTimeout(timer);
    throw new GrokError(`Grok request failed: ${(err as Error).message}`, { cause: err });
  }
  let body: ResponsesOutput;
  try {
    // The timeout also covers reading the body, not just the headers.
    if (!res.ok) {
      const detail = (await res.text().catch(() => "")).slice(0, 300);
      throw new GrokError(`Grok HTTP ${res.status}: ${detail}`);
    }
    body = (await res.json()) as ResponsesOutput;
  } catch (err) {
    if (err instanceof GrokError) throw err;
    throw new GrokError(`Grok response failed: ${(err as Error).message}`, { cause: err });
  } finally {
    clearTimeout(timer);
  }
  const text = outputText(body)
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/```\s*$/, "");
  try {
    return JSON.parse(text);
  } catch (err) {
    throw new GrokError("Grok returned invalid JSON", { cause: err });
  }
}
