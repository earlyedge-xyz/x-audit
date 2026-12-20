import { NextResponse, type NextRequest } from "next/server";
import { effectiveStatus, MESSAGES } from "@/lib/audit/v2/pipeline";
import { getAuditRepository } from "@/lib/repositories";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Polled by the live report page every ~2.5 s until complete or failed. */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const headers = { "Cache-Control": "no-store" };
  if (!/^[a-z0-9]{6,32}$/i.test(id)) return NextResponse.json({ error: "not found" }, { status: 404, headers });
  const a = await getAuditRepository().getAuditById(id);
  if (!a) return NextResponse.json({ error: "not found" }, { status: 404, headers });
  const status = effectiveStatus(a, new Date());
  const stageError = status === "failed" ? (a.stageError ?? MESSAGES.stalled) : null;
  return NextResponse.json({ status, report: a.report, stageError }, { headers });
}
