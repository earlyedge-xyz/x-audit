export function AnalysisPlaceholder({ label }: { label: string }) {
  return (
    <div className="rounded-2xl border border-dashed border-line p-6" role="status">
      <p className="flex items-center gap-2 text-sm text-neutral-400">
        <span className="h-2 w-2 animate-pulse rounded-full bg-accent" aria-hidden />
        {label}
      </p>
      <div className="mt-4 space-y-2" aria-hidden>
        <div className="h-3 w-3/4 animate-pulse rounded bg-line" />
        <div className="h-3 w-1/2 animate-pulse rounded bg-line" />
      </div>
    </div>
  );
}
