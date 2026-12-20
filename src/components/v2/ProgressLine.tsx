const LINES: Record<string, string> = {
  fetching: "Reading your last 30 days on X…",
  measured: "Numbers are in. Starting the analysis…",
  analyzing: "Finding your gaps and rewriting your weakest posts…",
};

export function ProgressLine({ status, postsFound }: { status: string; postsFound: number | null }) {
  const line = LINES[status];
  if (!line) return null;
  return (
    <p role="status" aria-live="polite" className="mt-4 flex items-center gap-2 font-mono text-xs text-accent">
      <span className="h-2 w-2 animate-pulse rounded-full bg-accent" aria-hidden />
      {line}
      {postsFound != null && status !== "fetching" && <span className="text-muted">({postsFound} of your posts found)</span>}
    </p>
  );
}
