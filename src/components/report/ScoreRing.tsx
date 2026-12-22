import { scoreTone } from "@/lib/intelligence/scoreTone";

const TONE_COLOR = { good: "var(--color-accent)", fair: "var(--color-warn)", poor: "var(--color-danger)" };

export function scoreColor(score: number): string {
  return TONE_COLOR[scoreTone(score)];
}

/** `responsive`: small on phones so the headline numbers stay above the fold, full size from md up. */
export function ScoreRing({ score, grade, responsive = false }: { score: number; grade: string; responsive?: boolean }) {
  const r = 52;
  const c = 2 * Math.PI * r;
  const offset = c * (1 - Math.max(0, Math.min(100, score)) / 100);
  const color = scoreColor(score);
  return (
    <div className={"relative shrink-0 " + (responsive ? "h-20 w-20 md:h-36 md:w-36" : "h-36 w-36")} role="img" aria-label={`Overall score ${score} out of 100, grade ${grade}`}>
      <svg viewBox="0 0 120 120" className="h-full w-full -rotate-90">
        <circle cx="60" cy="60" r={r} fill="none" stroke="var(--color-line)" strokeWidth="10" />
        <circle
          cx="60"
          cy="60"
          r={r}
          fill="none"
          stroke={color}
          strokeWidth="10"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={offset}
        />
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center">
        <div>
          <div className={"font-bold leading-none tabular-nums " + (responsive ? "text-2xl md:text-4xl" : "text-4xl")}>{score}</div>
          <div className={"mt-1 font-mono text-muted " + (responsive ? "text-[10px] md:text-xs" : "text-xs")}>
            {responsive ? <span className="hidden md:inline">/ 100 · </span> : "/ 100 · "}
            {responsive ? <span className="md:hidden">grade </span> : null}
            {grade}
          </div>
        </div>
      </div>
    </div>
  );
}
