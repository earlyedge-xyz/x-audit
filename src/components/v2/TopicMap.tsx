import type { AnalysisSection } from "@/lib/audit/v2/schema";
import { formatViews } from "./copy";
import { Icon } from "./Icon";
import type { PostRef } from "./postLookup";

function Cell({ ids, posts }: { ids: string[]; posts: Map<string, PostRef> }) {
  if (!ids.length) return <span className="text-neutral-600">—</span>;
  const views = ids.reduce((s, id) => s + (posts.get(id)?.post.views ?? 0), 0);
  return (
    <span className="flex flex-wrap items-center gap-x-2">
      <span className="text-white">{ids.length} post{ids.length === 1 ? "" : "s"}</span>
      {views > 0 && <span className="font-mono text-xs text-muted">{formatViews(views)} views</span>}
      {ids.slice(0, 3).map((id, i) => {
        const p = posts.get(id);
        return p ? (
          <a
            key={id}
            href={p.post.url}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`Post ${i + 1} on X (opens in a new tab)`}
            className="inline-flex min-h-8 items-center gap-0.5 rounded-md px-1 font-mono text-xs text-accent hover:underline"
          >
            #{i + 1}
            <Icon name="external" className="h-3 w-3" />
          </a>
        ) : null;
      })}
    </span>
  );
}

export function TopicMap({ topics, posts, competitor }: { topics: AnalysisSection["topics"]; posts: Map<string, PostRef>; competitor: string }) {
  if (!topics.length) return <p className="text-neutral-400">No clear topics found.</p>;
  return (
    <div className="overflow-x-auto rounded-2xl border border-line">
      <table className="w-full min-w-[560px] text-sm">
        <thead className="bg-panel font-mono text-xs uppercase tracking-widest text-muted">
          <tr>
            <th className="px-4 py-3 text-left font-normal">Topic</th>
            <th className="px-4 py-3 text-left font-normal">You</th>
            <th className="px-4 py-3 text-left font-normal">@{competitor}</th>
            <th className="px-4 py-3 text-left font-normal">Peers</th>
          </tr>
        </thead>
        <tbody>
          {topics.map((t) => {
            const missing = t.targetPostIds.length === 0;
            return (
              <tr key={t.topic} className={"border-t border-line " + (missing ? "bg-danger/5" : "")}>
                <td className="px-4 py-3 font-semibold">
                  {t.topic}
                  {missing && <span className="ml-2 font-mono text-xs font-normal text-danger">you don&apos;t cover this</span>}
                </td>
                <td className="px-4 py-3"><Cell ids={t.targetPostIds} posts={posts} /></td>
                <td className="px-4 py-3"><Cell ids={t.competitorPostIds} posts={posts} /></td>
                <td className="px-4 py-3"><Cell ids={t.peerPostIds} posts={posts} /></td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
