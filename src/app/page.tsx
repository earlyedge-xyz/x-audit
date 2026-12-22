import { AuditForm } from "@/components/AuditForm";
import { SiteHeader } from "@/components/SiteHeader";
import { CATEGORY_DEFS } from "@/lib/audit/schema";
import { featuredHandles } from "@/lib/intelligence";

export default function Home() {
  const turnstileSiteKey =
    process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY && process.env.TURNSTILE_SECRET_KEY ? process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY : null;

  return (
    <div className="grid-bg min-h-screen">
      <SiteHeader />
      <main className="mx-auto grid w-full max-w-6xl gap-12 px-5 pb-24 pt-8 lg:grid-cols-[1.1fr_1fr] lg:gap-16 lg:pt-16">
        <section>
          <p className="inline-flex items-center gap-2 rounded-full border border-line bg-panel px-3 py-1 font-mono text-xs uppercase tracking-widest text-muted">
            <span className="h-1.5 w-1.5 rounded-full bg-accent" /> Free · For crypto &amp; RWA teams
          </p>
          <h1 className="mt-6 text-4xl font-bold leading-[1.05] tracking-tight sm:text-6xl">
            Find out why your X account <span className="text-accent">isn&apos;t converting.</span>
          </h1>
          <p className="mt-6 max-w-xl text-lg text-neutral-300">
            Enter your handle and a competitor&apos;s. We review your recent posts on live X data and send back a scored audit with blunt
            fixes and a 14-day plan you can ship.
          </p>

          <ul className="mt-10 grid max-w-xl gap-3 sm:grid-cols-2">
            {CATEGORY_DEFS.map((c) => (
              <li key={c.key} className="flex items-center justify-between rounded-xl border border-line bg-panel/70 px-4 py-3">
                <span className="text-sm text-neutral-200">{c.label}</span>
                <span className="font-mono text-xs text-accent">{c.weight} pts</span>
              </li>
            ))}
          </ul>
        </section>

        <section className="lg:pt-4">
          <AuditForm suggestions={featuredHandles()} turnstileSiteKey={turnstileSiteKey} />
        </section>
      </main>
      <footer className="mx-auto max-w-6xl px-5 pb-10 text-xs text-neutral-600">
        © {new Date().getFullYear()} EarlyEdge · Audits are AI-generated from public X data and may contain mistakes.
      </footer>
    </div>
  );
}
