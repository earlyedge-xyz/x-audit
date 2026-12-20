import type { ScrapedPost } from "@/lib/metrics/types";
import { formatViews, shortDate } from "./copy";

export function PostCard({ post, handle, tag, highlight }: { post: ScrapedPost; handle: string; tag?: string; highlight?: "best" | "worst" }) {
  return (
    <article
      className={
        "flex h-full flex-col rounded-xl border bg-ink/60 p-4 text-sm " +
        (highlight === "best" ? "border-accent/60" : highlight === "worst" ? "border-danger/50" : "border-line")
      }
    >
      <header className="flex items-center justify-between gap-2 font-mono text-[11px] text-muted">
        <span>
          @{handle} · {shortDate(post.createdAt)}
        </span>
        {tag && <span className="rounded border border-line px-1.5 py-0.5 uppercase tracking-wider">{tag}</span>}
      </header>
      <p className="mt-2 line-clamp-5 flex-1 whitespace-pre-line leading-relaxed text-neutral-200 [overflow-wrap:anywhere]">{post.text || "(no text)"}</p>
      <footer className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-xs text-muted">
        <span>
          <span className="font-semibold text-white">{post.views == null ? "n/a" : formatViews(post.views)}</span> views
        </span>
        <span>{formatViews(post.likes)} likes</span>
        <span>{formatViews(post.replies)} replies</span>
        <a href={post.url} target="_blank" rel="noopener noreferrer" className="ml-auto text-accent hover:underline">
          View on X ↗
        </a>
      </footer>
    </article>
  );
}
