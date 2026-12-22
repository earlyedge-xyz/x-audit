import { AuditForm } from "@/components/AuditForm";
import { SiteHeader } from "@/components/SiteHeader";
import { calibration, featuredHandles } from "@/lib/intelligence";
import { PILLARS } from "@/lib/score/rubric";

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
            Enter your handle and a competitor&apos;s. We measure your last 30 days on live X data, score you and them out of 100, and send back an audit with blunt
            fixes and a 14-day plan you can ship.
          </p>

          <p className="mt-10 font-mono text-xs uppercase tracking-widest text-muted">Scored out of 100 · 5 pillars · follower-normalised</p>
          <ul className="mt-3 grid max-w-xl gap-3 sm:grid-cols-2">
            {PILLARS.map((p) => (
              <li key={p.key} className="rounded-xl border border-line bg-panel/70 px-4 py-3">
                <span className="flex items-center justify-between gap-3">
                  <span className="text-sm text-neutral-200">{p.label}</span>
                  <span className="font-mono text-xs text-accent">{calibration.pillarWeights[p.key]} pts</span>
                </span>
                <span className="mt-1 block text-xs text-muted">{p.blurb}</span>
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
