import type { MeasuredSection } from "@/lib/audit/v2/schema";
import { compareAgainstPeers, pickComparisons, QUIET_COMPETITOR_POSTS } from "./compare";
import { formatViews } from "./copy";
import { THEM_COLOR, YOU_COLOR } from "./ScoreGauge";

const YOU = YOU_COLOR;
const THEM = THEM_COLOR;

function Bar({ label, value, shown, max, color }: { label: string; value: number; shown: string; max: number; color: string }) {
  return (
    <div className="grid grid-cols-[minmax(0,7rem)_1fr_auto] items-center gap-3 text-sm">
      <span className="truncate font-mono text-xs text-neutral-300">{label}</span>
      <span className="h-2 overflow-hidden rounded-full bg-line" aria-hidden="true">
        <span
          className="block h-full rounded-full"
          style={{
            width: `${Math.max(2, (value / max) * 100)}%`,
            background: color,
          }}
        />
      </span>
      <span className="w-14 text-right font-mono tabular-nums text-white">{shown}</span>
    </div>
  );
}

/** A quiet competitor (under 5 posts in 30 days) can't be the yardstick: the callouts use the peer top quarter. */
export function quietCompetitor(m: MeasuredSection): boolean {
  return m.competitor.metrics.posts30d < QUIET_COMPETITOR_POSTS && m.peerQuartiles != null && m.peerQuartiles.medianViews != null;
}

export function Comparisons({ m }: { m: MeasuredSection }) {
  const quiet = quietCompetitor(m);
  const items = quiet ? compareAgainstPeers(m.target, m.peerQuartiles!, "the peer top quarter") : pickComparisons(m.target, m.competitor);
  if (!items.length) return <p className="text-neutral-400">Not enough numbers on both accounts to compare yet.</p>;
  const you = `@${m.target.profile.handle}`;
  const them = quiet ? "Peer top 25%" : `@${m.competitor.profile.handle}`;
  const c = m.competitor.metrics;
  return (
    <div>
      {quiet && (
        <div className="mb-4 rounded-2xl border border-line bg-panel p-4 text-sm text-neutral-300">
          <p>
            <strong className="text-white">
              @{m.competitor.profile.handle} posted only {c.posts30d} time
              {c.posts30d === 1 ? "" : "s"} in 30 days
            </strong>
            , too few to be a fair yardstick. These three compare you with the top quarter of {m.peerQuartiles!.count} {m.scopeLabel} instead.
          </p>
          <p className="mt-2 font-mono text-xs text-muted">
            @{m.competitor.profile.handle}: {c.medianViews == null ? "n/a" : formatViews(c.medianViews)} median views · {c.postsPerWeek.toFixed(1)} posts/week ·{" "}
            {c.repliesPerDay == null ? "replies n/a" : `${c.repliesPerDay.toFixed(1)} replies/day`} ·{" "}
            {m.competitor.profile.followers == null ? "followers n/a" : `${formatViews(m.competitor.profile.followers)} followers`}
          </p>
        </div>
      )}
      <ol className="grid gap-4 md:grid-cols-3">
        {items.map((c) => (
          <li key={c.key} className="flex flex-col rounded-2xl border border-line bg-panel p-5">
            <p className="font-mono text-xs uppercase tracking-wider text-muted">{c.label}</p>
            <p
              className={
                "mt-2 flex-1 text-lg font-semibold leading-snug " +
                (c.leader === "them" ? "text-white" : c.leader === "you" ? "text-accent" : "text-neutral-200")
              }
            >
              {c.headline}
            </p>
            <div className="mt-5 space-y-2">
              <Bar label={you} value={c.youValue} shown={c.you} max={Math.max(c.youValue, c.themValue)} color={YOU} />
              <Bar label={them} value={c.themValue} shown={c.them} max={Math.max(c.youValue, c.themValue)} color={THEM} />
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}
