import { NextResponse, type NextRequest } from "next/server";
import { summariseAudits, SUMMARY_WINDOW_DAYS } from "@/lib/audit/summary";
import { isMockMode } from "@/lib/providers";
import { getAuditRepository } from "@/lib/repositories";
import { bearerMatches } from "@/lib/security/bearer";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

/** Read-only: what was audited in the last 7 days, for the Audit Benchmark Bot. Keep the response backwards-compatible (see CLAUDE.md). */
export async function GET(req: NextRequest) {
  const token = process.env.INTERNAL_BENCHMARK_TOKEN;
  if (!token) return json({ error: "INTERNAL_BENCHMARK_TOKEN is not configured" }, 503);
  if (!bearerMatches(req.headers.get("authorization"), token)) return json({ error: "unauthorised" }, 401);
  try {
    const rows = await getAuditRepository().listCompletedAudits(new Date(Date.now() - SUMMARY_WINDOW_DAYS * 86_400_000));
    // Sample audits have made-up scores: never let them calibrate real ones.
    return json(summariseAudits(isMockMode() ? rows : rows.filter((r) => !r.provider.startsWith("mock"))));
  } catch (err) {
    console.error("[internal/audit-summary] failed", err);
    return json({ error: "summary failed" }, 500);
  }
}
