import type { MeasuredSection } from "@/lib/audit/v2/schema";
import { heroStats } from "./copy";

const TONE = { good: "text-accent", bad: "text-danger", neutral: "text-white" } as const;
const TONE_WORD = { good: "ahead", bad: "behind", neutral: "" } as const;

export function HeroStats({ m }: { m: MeasuredSection }) {
  return (
    <dl className="mt-8 grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-line bg-line lg:grid-cols-4">
      {heroStats(m).map((s, i) => (
        <div key={s.label} className="flex flex-col bg-panel p-4 sm:p-5">
          <dt className="font-mono text-xs uppercase tracking-wider text-muted">{s.label}</dt>
          <dd className={"mt-2 text-2xl font-bold tabular-nums tracking-tight sm:text-3xl " + TONE[s.tone]}>
            {s.value}
            {i > 0 && TONE_WORD[s.tone] && <span className="sr-only"> ({TONE_WORD[s.tone]})</span>}
          </dd>
          <dd className="mt-1 font-mono text-xs text-neutral-400 [overflow-wrap:anywhere]">{s.compare}</dd>
        </div>
      ))}
    </dl>
  );
}
