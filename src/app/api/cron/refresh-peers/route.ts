import { NextResponse, type NextRequest } from "next/server";
import { refreshDefiLlama } from "@/lib/defillama/refresh";
import { refreshPeers } from "@/lib/peers/refresh";
import { getAuditRepository } from "@/lib/repositories";
import { bearerMatches } from "@/lib/security/bearer";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Daily (Vercel cron, see vercel.json): DefiLlama snapshot (weekly; skipped if under 6 days old), then seed the peer list and refresh peers not refreshed in 6 days. */
export async function GET(req: NextRequest) {
  if (!bearerMatches(req.headers.get("authorization"), process.env.CRON_SECRET)) return NextResponse.json({ error: "unauthorised" }, { status: 401 });
  try {
    const started = Date.now();
    const repo = getAuditRepository();
    // Never throws; a failure keeps last week's snapshot and the peer refresh still runs.
    const defillama = await refreshDefiLlama(repo);
    // The peer refresh's time budget counts from the start of this run, so the route stays under maxDuration.
    const result = { defillama, ...(await refreshPeers(repo, new Date(), started)) };
    console.info("[cron/refresh-peers]", JSON.stringify(result));
    return NextResponse.json(result);
  } catch (err) {
    console.error("[cron/refresh-peers] failed", err);
    return NextResponse.json({ error: "refresh failed" }, { status: 500 });
  }
}
