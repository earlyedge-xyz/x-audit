import Link from "next/link";
import { SiteHeader } from "@/components/SiteHeader";

export default function AuditNotFound() {
  return (
    <div className="min-h-screen">
      <SiteHeader />
      <main className="mx-auto max-w-xl px-5 py-24 text-center">
        <p className="font-mono text-xs uppercase tracking-widest text-muted">404</p>
        <h1 className="mt-3 text-3xl font-bold">We couldn&apos;t find that audit</h1>
        <p className="mt-3 text-neutral-400">The link may be mistyped. Run a fresh audit, which takes about a minute.</p>
        <Link href="/" className="mt-8 inline-block rounded-full bg-accent px-6 py-3 font-semibold text-accent-ink">
          Run a free audit →
        </Link>
      </main>
    </div>
  );
}
