export function scoreColor(score: number): string {
  if (score >= 75) return "var(--color-accent)";
  if (score >= 55) return "var(--color-warn)";
  return "var(--color-danger)";
}

export function ScoreRing({ score, grade }: { score: number; grade: string }) {
  const r = 52;
  const c = 2 * Math.PI * r;
  const offset = c * (1 - Math.max(0, Math.min(100, score)) / 100);
  const color = scoreColor(score);
  return (
    <div className="relative h-36 w-36 shrink-0" role="img" aria-label={`Overall score ${score} out of 100, grade ${grade}`}>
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
          <div className="text-4xl font-bold leading-none tabular-nums">{score}</div>
          <div className="mt-1 font-mono text-xs text-muted">/ 100 · {grade}</div>
        </div>
      </div>
    </div>
  );
}
