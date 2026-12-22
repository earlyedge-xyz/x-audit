import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import { V1Report } from "@/components/report/V1Report";
import { LiveReport } from "@/components/v2/LiveReport";
import { AuditReportSchema } from "@/lib/audit/schema";
import { isV2Report } from "@/lib/audit/storedReport";
import { AuditV2ReportSchema } from "@/lib/audit/v2/schema";
import { effectiveStatus, MESSAGES } from "@/lib/audit/v2/pipeline";
import { featuredHandles } from "@/lib/intelligence";
import { getAuditRepository } from "@/lib/repositories";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = Promise<{ id: string }>;

const loadAudit = cache(async (id: string) => {
  if (!/^[a-z0-9]{6,32}$/i.test(id)) return null;
  const stored = await getAuditRepository().getAuditById(id);
  if (!stored) return null;
  if (isV2Report(stored.report)) {
    const parsed = AuditV2ReportSchema.safeParse(stored.report);
    if (!parsed.success) {
      console.error(`[audit/${id}] stored v2 report failed validation`, parsed.error.issues.slice(0, 3));
      return null;
    }
    const status = effectiveStatus(stored, new Date());
    return { kind: "v2" as const, status, stageError: status === "failed" ? (stored.stageError ?? MESSAGES.stalled) : null, report: parsed.data };
  }
  const parsed = AuditReportSchema.safeParse(stored.report);
  if (!parsed.success) {
    console.error(`[audit/${id}] stored report failed validation`, parsed.error.issues.slice(0, 3));
    return null;
  }
  return { kind: "v1" as const, report: parsed.data };
});

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { id } = await params;
  const audit = await loadAudit(id);
  if (!audit) return { title: "Audit not found | EarlyEdge" };
  let title: string;
  let description: string;
  if (audit.kind === "v1") {
    const r = audit.report;
    title = `@${r.target.handle} scored ${r.overallScore}/100 vs @${r.competitor.handle} | EarlyEdge X Audit`;
    description = r.summary;
  } else {
    const r = audit.report;
    title =
      r.overallScore != null
        ? `@${r.targetHandle} scored ${r.overallScore}/100 vs @${r.competitorHandle} | EarlyEdge X Audit`
        : `@${r.targetHandle} vs @${r.competitorHandle} | EarlyEdge X Audit`;
    description = r.analysis?.summary ?? r.v1Report?.summary ?? "A measured audit of an X account against its competitor and peers.";
  }
  return {
    title,
    description,
    openGraph: { title, description, type: "article" },
    twitter: { card: "summary_large_image", title, description },
  };
}

export default async function AuditPage({ params }: { params: Params }) {
  const { id } = await params;
  const audit = await loadAudit(id);
  if (!audit) notFound();
  if (audit.kind === "v1") return <V1Report report={audit.report} />;
  return (
    <LiveReport
      id={id}
      initial={{ status: audit.status, report: audit.report, stageError: audit.stageError }}
      suggestions={featuredHandles()}
      turnstileSiteKey={process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY || null}
    />
  );
}
