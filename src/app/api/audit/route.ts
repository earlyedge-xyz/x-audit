import { NextResponse, type NextRequest } from "next/server";
import { AuditError } from "@/lib/audit/errors";
import { runAudit } from "@/lib/audit/service";
import { getClientIp, hashIp } from "@/lib/security/ip";
import { verifyTurnstile } from "@/lib/security/turnstile";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// Live X search + reasoning can take a while; allow up to 5 minutes on Vercel.
export const maxDuration = 300;

function errorResponse(err: AuditError) {
  return NextResponse.json({ error: { code: err.code, message: err.message, field: err.field ?? null } }, { status: err.status });
}

export async function POST(req: NextRequest) {
  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
    if (!body || typeof body !== "object") throw new Error("not an object");
  } catch {
    return errorResponse(new AuditError("INVALID_INPUT", "Invalid request."));
  }

  const ip = getClientIp(req.headers);

  const turnstileOk = await verifyTurnstile(typeof body.turnstileToken === "string" ? body.turnstileToken : null, ip);
  if (!turnstileOk) {
    return errorResponse(new AuditError("TURNSTILE_FAILED", "Please complete the verification check and try again."));
  }

  try {
    const result = await runAudit({
      targetHandle: body.targetHandle as string,
      competitorHandle: body.competitorHandle as string,
      ipHash: hashIp(ip),
    });
    return NextResponse.json(result, { status: 200 });
  } catch (err) {
    if (err instanceof AuditError) return errorResponse(err);
    console.error("[api/audit] unhandled", err);
    return errorResponse(new AuditError("PROVIDER_ERROR", "Something went wrong. Please try again."));
  }
}
