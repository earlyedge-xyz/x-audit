import type { AccountSection } from "@/lib/audit/v2/schema";
import { formatViews } from "./copy";

function Card({ label, handle, section }: { label: string; handle: string; section: AccountSection | null }) {
  const p = section?.profile;
  const m = section?.metrics;
  return (
    <div className="rounded-xl border border-line bg-ink/60 p-4">
      <p className="font-mono text-xs uppercase tracking-widest text-muted">{label}</p>
      <div className="mt-2 flex items-center gap-3">
        {p?.avatarUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={p.avatarUrl} alt="" className="h-10 w-10 rounded-full border border-line" />
        ) : (
          <span className="h-10 w-10 shrink-0 animate-pulse rounded-full bg-line" aria-hidden />
        )}
        <div className="min-w-0">
          <a href={`https://x.com/${handle}`} target="_blank" rel="noopener noreferrer" className="font-semibold hover:text-accent">
            {p?.displayName ?? `@${handle}`}
          </a>
          <p className="font-mono text-xs text-muted">
            @{handle}
            {p?.followers != null && <> · {formatViews(p.followers)} followers</>}
          </p>
        </div>
      </div>
      {p?.bio && <p className="mt-2 line-clamp-2 text-sm text-neutral-400">&ldquo;{p.bio}&rdquo;</p>}
      {m && (
        <p className="mt-2 font-mono text-xs text-neutral-400">
          {m.postsCapped ? `${m.posts30d}+` : m.posts30d} posts in 30 days · {m.medianViews == null ? "views n/a" : `${formatViews(m.medianViews)} median views`}
          {m.repliesPerDay != null ? ` · ${m.repliesPerDay.toFixed(1)} replies/day` : ""}
        </p>
      )}
    </div>
  );
}

export function ProfileCards({ target, competitor, measured }: { target: string; competitor: string; measured: { target: AccountSection; competitor: AccountSection } | null }) {
  return (
    <dl className="mt-8 grid gap-3 border-t border-line pt-6 text-sm sm:grid-cols-2">
      <Card label="You" handle={target} section={measured?.target ?? null} />
      <Card label="Competitor" handle={competitor} section={measured?.competitor ?? null} />
    </dl>
  );
}
