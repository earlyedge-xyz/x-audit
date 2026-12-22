import type { ScrapedPost } from "@/lib/metrics/types";
import { clipText } from "@/lib/text";
import { formatViews, shortDate } from "./copy";
import { Icon } from "./Icon";

export function PostCard({ post, handle, tag, highlight }: { post: ScrapedPost; handle: string; tag?: string; highlight?: "best" | "worst" }) {
  return (
    <article
      className={
        "flex h-full flex-col rounded-xl border bg-ink/60 p-4 text-sm " +
        (highlight === "best" ? "border-accent/60" : highlight === "worst" ? "border-danger/50" : "border-line")
      }
    >
      <header className="flex items-center justify-between gap-2 font-mono text-xs text-muted">
        <span>
          @{handle} · {shortDate(post.createdAt)}
        </span>
        {tag && <span className="rounded border border-line px-1.5 py-0.5 uppercase tracking-wider">{tag}</span>}
      </header>
      {/* Clipped at a word boundary (older reports stored text cut mid-word). */}
      <p className="mt-2 line-clamp-6 flex-1 whitespace-pre-line leading-relaxed text-neutral-200 [overflow-wrap:anywhere]">{post.text ? clipText(post.text, 280) : "(no text)"}</p>
      <footer className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-xs text-muted">
        <span>
          <span className="font-semibold text-white">{post.views == null ? "n/a" : formatViews(post.views)}</span> views
        </span>
        <span>{formatViews(post.likes)} likes</span>
        <span>{formatViews(post.replies)} replies</span>
        <a
          href={post.url}
          target="_blank"
          rel="noopener noreferrer"
          className="-my-2 -mr-2 ml-auto inline-flex min-h-11 items-center gap-1 rounded-md px-2 text-accent hover:underline"
        >
          View on X <Icon name="external" />
          <span className="sr-only"> (opens in a new tab)</span>
        </a>
      </footer>
    </article>
  );
}
