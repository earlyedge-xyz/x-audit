import Link from "next/link";
import { Icon } from "@/components/v2/Icon";

export function SiteHeader({ right }: { right?: React.ReactNode }) {
  const cta = process.env.NEXT_PUBLIC_CTA_URL || "https://earlyedge.xyz";
  return (
    <header className="mx-auto flex w-full max-w-6xl items-center justify-between px-5 py-5">
      <Link href="/" className="flex items-center gap-2 font-semibold tracking-tight">
        <span className="grid h-7 w-7 place-items-center rounded-md bg-accent font-mono text-sm font-bold text-accent-ink">E</span>
        <span>EarlyEdge</span>
        <span className="ml-1 rounded border border-line px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-widest text-muted">X Audit</span>
      </Link>
      <div className="flex items-center gap-3">
        {right}
        <a
          href={cta}
          target="_blank"
          rel="noopener noreferrer"
          className="hidden min-h-11 items-center gap-1 rounded-full border border-line px-4 py-2 text-sm text-neutral-200 transition hover:border-neutral-500 sm:inline-flex"
        >
          earlyedge.xyz <Icon name="external" />
        </a>
      </div>
    </header>
  );
}
