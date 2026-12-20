import { NextResponse, type NextRequest } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { refreshPeers } from "@/lib/peers/refresh";
import { getAuditRepository } from "@/lib/repositories";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

function authorised(req: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const given = Buffer.from(req.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/** Weekly (Vercel cron, see vercel.json): seed the peer list and refresh peer snapshots. */
export async function GET(req: NextRequest) {
  if (!authorised(req)) return NextResponse.json({ error: "unauthorised" }, { status: 401 });
  try {
    const result = await refreshPeers(getAuditRepository());
    console.info("[cron/refresh-peers]", JSON.stringify(result));
    return NextResponse.json(result);
  } catch (err) {
    console.error("[cron/refresh-peers] failed", err);
    return NextResponse.json({ error: "refresh failed" }, { status: 500 });
  }
}
