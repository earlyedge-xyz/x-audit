import type { AccountScore } from "@/lib/score/pillars";
import { TIERS } from "@/lib/score/pillars";

/** Series colours (validated on the dark panel): you, competitor. Same as the charts. */
export const YOU_COLOR = "#84a91c";
export const THEM_COLOR = "#6f9cf5";

/** Tier colours; every use is paired with the tier's name. */
export const TIER_COLOR: Record<AccountScore["tier"], string> = {
  Weak: "var(--color-danger)",
  Developing: "var(--color-warn)",
  Competitive: "#e8d44d",
  Strong: "#9fd356",
  Elite: "var(--color-accent)",
};

const CX = 110;
const CY = 106;
const R = 90;
/** Angle for a 0-100 score: 180° (left) to 0° (right). */
const pt = (score: number, r = R) => {
  const a = Math.PI * (1 - Math.max(0, Math.min(100, score)) / 100);
  return [CX + r * Math.cos(a), CY - r * Math.sin(a)] as const;
};
const arc = (from: number, to: number, r = R) => {
  const [x1, y1] = pt(from, r);
  const [x2, y2] = pt(to, r);
  return `M ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r} ${r} 0 0 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`;
};

export function TierBadge({ tier, small = false }: { tier: AccountScore["tier"]; small?: boolean }) {
  return (
    <span
      className={"inline-flex items-center gap-1.5 rounded-full border font-mono uppercase tracking-wider " + (small ? "px-2 py-0.5 text-xs" : "px-3 py-1 text-xs")}
      style={{ borderColor: TIER_COLOR[tier], color: TIER_COLOR[tier] }}
    >
      <span className="h-1.5 w-1.5 rounded-full" style={{ background: TIER_COLOR[tier] }} aria-hidden="true" />
      {tier}
    </span>
  );
}

/** Semicircle meter: tier bands, a needle at your score, and a marker for the competitor's. */
export function ScoreGauge({ you, them, competitor }: { you: AccountScore; them: AccountScore | null; competitor: string }) {
  const bands = [...TIERS].reverse().map((t, i, all) => ({ label: t.label, from: t.min, to: i < all.length - 1 ? all[i + 1].min : 100 }));
  // A short pointer across the arc (a full needle would run through the number).
  const [px1, py1] = pt(you.total, R - 13);
  const [px2, py2] = pt(you.total, R + 11);
  const [tx, ty] = them ? pt(them.total, R + 9) : [0, 0];
  return (
    <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-end sm:gap-6">
      <figure className="relative w-[240px] shrink-0" role="img" aria-label={`Score ${you.total} out of 100, ${you.tier}${them ? `. @${competitor}: ${them.total}, ${them.tier}` : ""}`}>
        <svg viewBox="0 0 220 122" className="w-full overflow-visible">
          {bands.map((b) => (
            <path key={b.label} d={arc(b.from + 0.6, b.to - 0.6)} fill="none" stroke={TIER_COLOR[b.label]} strokeOpacity={0.22} strokeWidth={14}>
              <title>{`${b.label}: ${b.from}–${b.to === 100 ? 100 : b.to - 1}`}</title>
            </path>
          ))}
          <path d={arc(0, Math.max(0.8, you.total))} fill="none" stroke={TIER_COLOR[you.tier]} strokeWidth={14} strokeLinecap="butt" />
          <line x1={px1} y1={py1} x2={px2} y2={py2} stroke="var(--color-panel)" strokeWidth={7} strokeLinecap="round" />
          <line x1={px1} y1={py1} x2={px2} y2={py2} stroke="white" strokeWidth={3} strokeLinecap="round" />
          {them && (
            <g>
              <title>{`@${competitor}: ${them.total}`}</title>
              <circle cx={tx} cy={ty} r={5} fill={THEM_COLOR} stroke="var(--color-panel)" strokeWidth={2} />
            </g>
          )}
        </svg>
        <figcaption className="absolute inset-x-0 bottom-0 text-center">
          <span className="block text-5xl font-bold leading-none tabular-nums">{you.total}</span>
          <span className="font-mono text-xs text-muted">/ 100</span>
        </figcaption>
      </figure>
      <div className="flex flex-col items-center gap-3 sm:items-start">
        <TierBadge tier={you.tier} />
        {them && (
          <div className="rounded-xl border border-line bg-ink/60 px-3 py-2 text-sm">
            <span className="flex items-center gap-2 font-mono text-xs text-muted">
              <span className="h-2.5 w-2.5 rounded-full" style={{ background: THEM_COLOR }} aria-hidden="true" />@{competitor}
            </span>
            <span className="mt-1 flex items-center gap-2">
              <span className="text-2xl font-bold tabular-nums">{them.total}</span>
              <span className="font-mono text-xs text-muted">/ 100</span>
              <TierBadge tier={them.tier} small />
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
