import { normalizeHandle } from "@/lib/audit/handles";
import { resolveProject } from "@/lib/defillama/resolve";
import { grokJson } from "@/lib/grok/json";
import type { AccountData } from "@/lib/metrics/types";
import type { AuditRepository } from "@/lib/repositories/types";
import { CATEGORIES, CHAINS, isCategory, isChain, type Category, type Chain } from "./taxonomy";

export type Classification = { chain: Chain; category: Category; source: "tracked" | "defillama" | "model" };

const SYSTEM = `You classify crypto projects by their X profile. Use only the bio and posts given. Pick the closest chain and category from the allowed lists; use "multichain" when a project clearly spans several chains, and "other" when nothing fits.`;

/** Chain + category for an audited account: the tracked list, else its DefiLlama project, else a quick model call. */
export async function classifyAccount(data: AccountData, repo: AuditRepository): Promise<Classification> {
  const handle = normalizeHandle(data.profile.handle);
  // Only curated accounts: discovered ones carry another audit's (possibly DefiLlama-derived) category.
  const tracked = (await repo.listTrackedAccounts({ curated: true })).find((a) => a.handle === handle);
  if (tracked && isChain(tracked.chain) && isCategory(tracked.category)) {
    return { chain: tracked.chain, category: tracked.category, source: "tracked" };
  }
  try {
    const llama = await resolveProject(data.profile.handle, data.profile.displayName, repo);
    if (llama?.project.category) return { chain: llama.project.chain, category: llama.project.category, source: "defillama" };
  } catch (err) {
    console.warn(`[classify] DefiLlama lookup skipped: ${(err as Error).message}`);
  }
  try {
    const posts = data.posts
      .slice(0, 15)
      .map((p) => `- ${p.text.replace(/\s+/g, " ").slice(0, 280)}`)
      .join("\n");
    const out = (await grokJson({
      system: SYSTEM,
      user: `Account: @${data.profile.handle} (${data.profile.displayName ?? "no name"})\nBio: ${data.profile.bio ?? "(none)"}\nRecent posts:\n${posts || "(none)"}`,
      schemaName: "classification",
      schema: {
        type: "object",
        properties: { chain: { type: "string", enum: [...CHAINS] }, category: { type: "string", enum: [...CATEGORIES] } },
        required: ["chain", "category"],
        additionalProperties: false,
      },
      timeoutMs: 30_000,
    })) as { chain?: unknown; category?: unknown };
    if (isChain(out?.chain) && isCategory(out?.category)) return { chain: out.chain, category: out.category, source: "model" };
  } catch (err) {
    console.warn(`[classify] fell back to other/other: ${(err as Error).message}`);
  }
  return { chain: "other", category: "other", source: "model" };
}
