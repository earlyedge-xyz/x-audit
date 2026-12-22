import type { AffiliateItem, MeasuredSection } from "@/lib/audit/v2/schema";

const ROLE_LABEL: Record<NonNullable<AffiliateItem["role"]>, string> = {
  founder: "Founder",
  exec: "Exec",
  "sub-brand": "Sub-brand",
  ecosystem: "Ecosystem",
};

function List({ handle, items }: { handle: string; items: AffiliateItem[] }) {
  return (
    <div className="rounded-xl border border-line bg-ink/60 p-4">
      <h3 className="font-semibold">@{handle}</h3>
      {items.length ? (
        <ul className="mt-3 grid gap-3">
          {items.map((a) => (
            <li key={a.handle} className="text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <a href={`https://x.com/${a.handle}`} target="_blank" rel="noopener noreferrer" className="text-neutral-200 hover:text-accent">
                  @{a.handle}
                </a>
                <span className="rounded-full border border-line px-2.5 py-0.5 font-mono text-xs text-muted">{a.role ? ROLE_LABEL[a.role] : "Mentioned in bio"}</span>
              </div>
              {a.note && <p className="mt-1 text-neutral-400">{a.note}</p>}
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-3 text-sm text-neutral-400">No linked accounts found.</p>
      )}
    </div>
  );
}

export function Affiliates({ m }: { m: MeasuredSection }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <List handle={m.target.profile.handle} items={m.affiliates.target} />
      <List handle={m.competitor.profile.handle} items={m.affiliates.competitor} />
    </div>
  );
}
