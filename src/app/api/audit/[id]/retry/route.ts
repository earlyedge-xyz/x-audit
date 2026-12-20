import { after, NextResponse, type NextRequest } from "next/server";
import { beginRetry, continueAnalysis } from "@/lib/audit/v2/pipeline";
import { getAuditRepository } from "@/lib/repositories";
import { getClientIp, hashIp } from "@/lib/security/ip";
import { checkRateLimit } from "@/lib/security/rateLimit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Re-runs only the analysis of a failed audit whose measured sections are already saved. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[a-z0-9]{6,32}$/i.test(id)) return NextResponse.json({ error: { message: "Not found." } }, { status: 404 });
  const repo = getAuditRepository();
  const audit = await repo.getAuditById(id);
  if (!audit) return NextResponse.json({ error: { message: "Not found." } }, { status: 404 });

  const ipHash = hashIp(getClientIp(req.headers));
  const rl = await checkRateLimit(repo, ipHash);
  if (!rl.allowed) {
    return NextResponse.json({ error: { message: `You've run ${rl.limit} fresh audits in the last hour. Try again later.` } }, { status: 429 });
  }
  if (!(await beginRetry(id, repo))) {
    return NextResponse.json({ error: { message: "This audit can't be retried. Run a new audit instead." } }, { status: 409 });
  }
  await repo.logRequest({
    auditId: id,
    targetHandle: audit.targetHandle,
    competitorHandle: audit.competitorHandle,
    overallScore: null,
    cached: false,
    status: "created",
    ipHash,
  });
  after(() => continueAnalysis(id, repo));
  return NextResponse.json({ ok: true }, { status: 202 });
}
