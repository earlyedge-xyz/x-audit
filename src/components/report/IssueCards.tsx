import type { Issue } from "@/lib/audit/schema";

const SEVERITY: Record<Issue["severity"], string> = {
  high: "border-danger/50 text-danger",
  medium: "border-warn/50 text-warn",
  low: "border-line text-muted",
};

export function IssueCards({ issues, flagUnlinked = false }: { issues: Issue[]; flagUnlinked?: boolean }) {
  return (
    <ol className="grid gap-4">
      {issues.map((issue, i) => (
        <li key={i} className="rounded-2xl border border-line bg-panel p-5 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <h3 className="text-lg font-semibold leading-snug">
              <span className="mr-2 font-mono text-muted">{String(i + 1).padStart(2, "0")}</span>
              {issue.title}
            </h3>
            <span className={`rounded-full border px-2.5 py-0.5 font-mono text-[11px] uppercase tracking-wider ${SEVERITY[issue.severity]}`}>
              {issue.severity}
            </span>
          </div>
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            <div className="rounded-xl border border-line bg-ink p-4">
              <p className="font-mono text-[11px] uppercase tracking-widest text-muted">Evidence</p>
              <p className="mt-2 text-sm leading-relaxed text-neutral-200">{issue.evidence}</p>
              {issue.postUrl && (
                <a
                  href={issue.postUrl}
                  target="_blank"
                  rel="noopener noreferrer nofollow"
                  className="mt-3 inline-block text-sm font-medium text-accent underline-offset-4 hover:underline"
                >
                  View post on X ↗
                </a>
              )}
              {!issue.postUrl && flagUnlinked && (
                <p className="mt-3 inline-block rounded border border-line px-1.5 py-0.5 font-mono text-[11px] uppercase tracking-wider text-muted">
                  No post link · pattern, not one post
                </p>
              )}
            </div>
            <div className="rounded-xl border border-accent/30 bg-accent/5 p-4">
              <p className="font-mono text-[11px] uppercase tracking-widest text-accent">The fix</p>
              <p className="mt-2 text-sm leading-relaxed text-neutral-100">{issue.fix}</p>
            </div>
          </div>
        </li>
      ))}
    </ol>
  );
}
