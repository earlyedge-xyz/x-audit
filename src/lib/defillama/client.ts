import type { RawParent, RawProtocol } from "./aggregate";

const BASE = "https://api.llama.fi";
const TIMEOUT_MS = 45_000;

async function getJson(path: string): Promise<unknown> {
  const res = await fetch(`${BASE}${path}`, { signal: AbortSignal.timeout(TIMEOUT_MS), headers: { accept: "application/json" }, cache: "no-store" });
  if (!res.ok) throw new Error(`DefiLlama ${path} returned ${res.status}`);
  return res.json();
}

/** DefiLlama's free public API: two requests, made at most once a week by the cron. */
export async function fetchDefiLlama(): Promise<{ protocols: RawProtocol[]; parents: RawParent[] }> {
  const [protocols, lite] = await Promise.all([getJson("/protocols"), getJson("/lite/protocols2")]);
  const parents = (lite as { parentProtocols?: unknown })?.parentProtocols;
  if (!Array.isArray(protocols) || !Array.isArray(parents)) throw new Error("DefiLlama returned an unexpected shape");
  return { protocols: protocols as RawProtocol[], parents: parents as RawParent[] };
}
