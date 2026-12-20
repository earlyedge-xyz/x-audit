export function StickyCta({ target }: { target: string }) {
  const url = process.env.NEXT_PUBLIC_CTA_URL || "https://earlyedge.xyz";
  return (
    <div className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-ink/90 pb-[env(safe-area-inset-bottom)] backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-5 py-3">
        <p className="text-sm text-neutral-200">
          <span className="font-semibold text-white">
            <span className="sm:hidden">Fix this in 14 days?</span>
            <span className="hidden sm:inline">Want EarlyEdge to fix this in 14 days?</span>
          </span>{" "}
          <span className="hidden text-muted md:inline">We run X growth for crypto &amp; RWA teams like @{target}.</span>
        </p>
        <a
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-11 shrink-0 items-center rounded-full bg-accent px-5 py-2.5 text-center text-sm font-semibold text-accent-ink transition hover:brightness-110"
        >
          Book a call →
        </a>
      </div>
    </div>
  );
}
