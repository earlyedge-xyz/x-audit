import type { MeasuredSection } from "@/lib/audit/v2/schema";
import { spikeWarning } from "@/lib/intelligence/display";
import { FORMAT_LABEL, type Affiliate } from "@/lib/score/rubric";
import { formatViews } from "./copy";
import { PostCard } from "./PostCard";
import { THEM_COLOR, YOU_COLOR } from "./ScoreGauge";

type Side = MeasuredSection["target"];
/** Categorical slots 1-3 (validated on the dark panel): reply destinations. */
const MIX = [
  { key: "external", label: "Other accounts' conversations", color: "#338ced" },
  { key: "underOwnPosts", label: "Under your own posts (support)", color: "#e76624" },
  { key: "ownThreads", label: "Your own threads", color: "#00a888" },
] as const;

const pct = (x: number) => `${Math.round(x * 100)}%`;

function MixBar({ side }: { side: Side }) {
  const mix = side.metrics.replyMix;
  const total = mix ? mix.external + mix.underOwnPosts + mix.ownThreads : 0;
  if (mix === undefined) return <p className="text-sm text-muted">Reply destinations were added after this report was made.</p>;
  if (!mix || !total) return <p className="text-sm text-muted">{side.repliesFetched ? "No replies in the last 30 days." : "Replies couldn't be read."}</p>;
  return (
    <div className="flex h-3 gap-0.5 overflow-hidden rounded-full" role="img" aria-label={MIX.map((x) => `${x.label} ${pct(mix[x.key] / total)}`).join(", ")}>
      {MIX.filter((x) => mix[x.key] > 0).map((x) => (
        <span key={x.key} className="h-full first:rounded-l-full last:rounded-r-full" style={{ width: `${(mix[x.key] / total) * 100}%`, background: x.color }} title={`${x.label}: ${mix[x.key]} (${pct(mix[x.key] / total)})`} />
      ))}
    </div>
  );
}

function Stat({ label, you, them }: { label: string; you: string; them: string }) {
  return (
    <div className="rounded-xl border border-line bg-ink/40 p-4">
      <p className="font-mono text-xs uppercase tracking-wider text-muted">{label}</p>
      <p className="mt-1 text-2xl font-bold tabular-nums">{you}</p>
      <p className="font-mono text-xs text-muted">competitor: {them}</p>
    </div>
  );
}

export function ReplyGame({ m }: { m: MeasuredSection }) {
  const t = m.target;
  const c = m.competitor;
  const share = (s: Side) => {
    const mix = s.metrics.replyMix;
    const total = mix ? mix.external + mix.underOwnPosts + mix.ownThreads : 0;
    return mix && total ? pct(mix.external / total) : "n/a";
  };
  const perDay = (s: Side) => (s.metrics.repliesPerDay == null ? "n/a" : s.metrics.repliesPerDay.toFixed(1));
  const perReply = (s: Side) => (s.metrics.medianReplyViews == null ? "n/a" : formatViews(s.metrics.medianReplyViews));
  const [best, weakest] = t.replyExamples;
  return (
    <div className="grid gap-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <Stat label="Replies per day" you={perDay(t)} them={perDay(c)} />
        <Stat label="Median views per reply" you={perReply(t)} them={perReply(c)} />
        <Stat label="Replies that reach new people" you={share(t)} them={share(c)} />
      </div>
      <div className="rounded-xl border border-line bg-ink/40 p-4">
        <p className="text-sm font-semibold">Where your replies go</p>
        <div className="mt-3 grid gap-3">
          {[
            { side: t, name: `@${t.profile.handle} (you)` },
            { side: c, name: `@${c.profile.handle}` },
          ].map(({ side, name }) => (
            <div key={name} className="grid gap-1.5 sm:grid-cols-[10rem_1fr] sm:items-center">
              <span className="truncate font-mono text-xs text-neutral-300">{name}</span>
              <MixBar side={side} />
            </div>
          ))}
        </div>
        <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 font-mono text-xs text-muted">
          {MIX.map((x) => (
            <li key={x.key} className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm" style={{ background: x.color }} aria-hidden="true" />
              {x.label}
            </li>
          ))}
        </ul>
        <p className="mt-3 text-xs text-muted">Replies in other accounts&apos; conversations are the ones new people see. Support replies and self-threads mostly reach people who already follow you.</p>
      </div>
      {best && (
        <div className="grid gap-3 md:grid-cols-2">
          <PostCard post={best} handle={t.profile.handle} tag="best reply" highlight="best" />
          {weakest && weakest.id !== best.id && <PostCard post={weakest} handle={t.profile.handle} tag="weakest reply" highlight="worst" />}
        </div>
      )}
    </div>
  );
}

function initials(h: string) {
  return h.replace(/[^a-z0-9]/gi, "").slice(0, 2).toUpperCase();
}

const ROLE_LABEL: Record<NonNullable<Affiliate["role"]>, string> = { founder: "Founder", exec: "Exec", "sub-brand": "Sub-brand", ecosystem: "Ecosystem" };
function sourceLabel(a: Affiliate): string {
  if (a.role) return ROLE_LABEL[a.role];
  return a.source === "x-affiliate" ? "X affiliate label" : "Linked in your bio";
}

export function Affiliates({ m }: { m: MeasuredSection }) {
  const a = m.affiliates?.target;
  if (!a) return <p className="text-neutral-400">Affiliate checks were added after this report was made.</p>;
  if (!a.checked) return <p className="text-neutral-400">We couldn&apos;t check affiliated accounts for this report.</p>;
  if (!a.list.length) {
    return (
      <div className="rounded-2xl border border-warn/40 bg-warn/5 p-5">
        <p className="font-semibold">No affiliates found</p>
        <p className="mt-1 text-sm leading-relaxed text-neutral-300">
          X shows no affiliate label for @{m.target.profile.handle}, and the bio links no founder or sub-brand accounts
          {a.xAffiliatesCount ? ` (X reports ${a.xAffiliatesCount} affiliated accounts, but doesn't list them publicly)` : ""}. Founders and sub-brands that quote your
          launches within the first hour put each post in front of a second audience that already trusts them: it&apos;s the cheapest reach a project has.
        </p>
      </div>
    );
  }
  return (
    <div>
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {a.list.map((x) => (
          <li key={x.handle} className="flex gap-3 rounded-2xl border border-line bg-panel p-4">
            {x.avatarUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={x.avatarUrl} alt="" className="h-11 w-11 shrink-0 rounded-full border border-line object-cover" />
            ) : (
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full border border-line bg-ink font-mono text-xs text-muted" aria-hidden="true">
                {initials(x.handle)}
              </span>
            )}
            <div className="min-w-0">
              <a href={`https://x.com/${x.handle}`} target="_blank" rel="noopener noreferrer" className="block truncate font-semibold hover:text-accent">
                @{x.handle}
              </a>
              <p className="font-mono text-xs text-muted">
                {x.followers == null ? "followers n/a" : `${formatViews(x.followers)} followers`} · {x.posts30d == null ? "activity n/a" : `${x.posts30d} posts / 30d`}
              </p>
              <p className={"mt-1 text-sm " + ((x.amplifications ?? 0) > 0 ? "text-accent" : "text-neutral-300")}>
                {x.amplifications == null
                  ? "Couldn't check amplification."
                  : x.amplifications > 0
                    ? `Amplified you ${x.amplifications}× in 30 days (reposts + quotes).`
                    : "Didn't repost or quote you in 30 days."}
              </p>
              {x.note && <p className="mt-1 text-sm text-neutral-400">{x.note}</p>}
              <p className="mt-1 font-mono text-xs text-muted">{sourceLabel(x)}</p>
            </div>
          </li>
        ))}
      </ul>
      {a.xAffiliatesCount ? <p className="mt-2 text-xs text-muted">X reports {a.xAffiliatesCount} affiliated accounts for @{m.target.profile.handle}; it doesn&apos;t list them publicly.</p> : null}
    </div>
  );
}

export function FormatRoi({ m }: { m: MeasuredSection }) {
  const t = m.target.metrics;
  const c = m.competitor.metrics;
  const formats = (t.formats ?? []).filter((f) => f.medianViews != null);
  const cMap = new Map((c.formats ?? []).map((f) => [f.format, f]));
  const max = Math.max(1, ...formats.map((f) => f.medianViews ?? 0), ...[...cMap.values()].map((f) => f.medianViews ?? 0));
  const spike = (s: number | null | undefined) => (s == null ? "n/a" : pct(s));
  return (
    <div className="grid gap-4 md:grid-cols-[1.6fr_1fr]">
      <div className="rounded-xl border border-line bg-ink/40 p-4">
        <p className="text-sm font-semibold">Median views by post format</p>
        <div className="mt-2 flex flex-wrap gap-x-4 font-mono text-xs text-muted">
          <span className="flex items-center gap-1.5">
            <span className="h-2 w-4 rounded-sm" style={{ background: YOU_COLOR }} aria-hidden="true" />you
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2 w-4 rounded-sm" style={{ background: THEM_COLOR }} aria-hidden="true" />@{m.competitor.profile.handle}
          </span>
        </div>
        {formats.length ? (
          <ul className="mt-3 grid gap-3">
            {formats.map((f) => {
              const theirs = cMap.get(f.format);
              return (
                <li key={f.format} className="grid grid-cols-[6.5rem_1fr_auto] items-center gap-x-3 gap-y-1 text-sm">
                  <span className="text-neutral-200">
                    {FORMAT_LABEL[f.format]} <span className="font-mono text-xs text-muted">×{f.posts}</span>
                  </span>
                  <span className="h-2 rounded-full bg-line" title={`You: ${formatViews(f.medianViews!)} median views over ${f.posts} posts`}>
                    <span className="block h-full rounded-full" style={{ width: `${Math.max(2, (f.medianViews! / max) * 100)}%`, background: YOU_COLOR }} />
                  </span>
                  <span className="w-12 text-right font-mono text-xs tabular-nums">{formatViews(f.medianViews!)}</span>
                  <span />
                  <span className="h-2 rounded-full bg-line" title={theirs?.medianViews != null ? `@${m.competitor.profile.handle}: ${formatViews(theirs.medianViews)} over ${theirs.posts} posts` : "No posts in this format"}>
                    {theirs?.medianViews != null && <span className="block h-full rounded-full" style={{ width: `${Math.max(2, (theirs.medianViews / max) * 100)}%`, background: THEM_COLOR }} />}
                  </span>
                  <span className="w-12 text-right font-mono text-xs tabular-nums text-muted">{theirs?.medianViews != null ? formatViews(theirs.medianViews) : "–"}</span>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="mt-3 text-sm text-muted">Post formats were added after this report was made.</p>
        )}
      </div>
      <div className="rounded-xl border border-line bg-ink/40 p-4">
        <p className="text-sm font-semibold">Spike dependency</p>
        <p className="mt-1 text-xs text-muted">Share of 30-day views from the top 2 posts. Over {pct(spikeWarning)} means the month rides on spikes.</p>
        <p className={"mt-3 text-4xl font-bold tabular-nums " + ((t.spikeShare ?? 0) > spikeWarning ? "text-warn" : "text-white")}>{spike(t.spikeShare)}</p>
        <p className="font-mono text-xs text-muted">you · @{m.competitor.profile.handle}: {spike(c.spikeShare)}</p>
      </div>
    </div>
  );
}
