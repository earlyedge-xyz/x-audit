import type { AnalysisSection } from "@/lib/audit/v2/schema";
import { PostCard } from "./PostCard";
import type { PostRef } from "./postLookup";

export function Rewrites({ rewrites, posts }: { rewrites: AnalysisSection["rewrites"]; posts: Map<string, PostRef> }) {
  const items = rewrites.map((r) => ({ r, before: posts.get(r.postId), beat: r.beatenByPostId ? posts.get(r.beatenByPostId) : undefined })).filter((x) => x.before);
  if (!items.length) return <p className="text-neutral-400">No rewrites this time.</p>;
  return (
    <div className="grid gap-6">
      {items.map(({ r, before, beat }) => (
        <div key={r.postId} className="grid gap-3 rounded-2xl border border-line bg-panel p-5 lg:grid-cols-3">
          <div>
            <p className="mb-2 font-mono text-[11px] uppercase tracking-widest text-muted">Before</p>
            <PostCard post={before!.post} handle={before!.handle} highlight="worst" />
          </div>
          <div>
            <p className="mb-2 font-mono text-[11px] uppercase tracking-widest text-accent">After</p>
            <div className="rounded-xl border border-accent/60 bg-accent/5 p-4 text-sm">
              <p className="whitespace-pre-line leading-relaxed text-white">{r.rewrite}</p>
              <p className="mt-3 text-xs text-neutral-400">
                <strong className="text-neutral-200">Why:</strong> {r.why}
              </p>
            </div>
          </div>
          <div>
            <p className="mb-2 font-mono text-[11px] uppercase tracking-widest text-muted">What beat it</p>
            {beat ? <PostCard post={beat.post} handle={beat.handle} tag={beat.who} highlight="best" /> : <p className="text-sm text-neutral-500">No comparable post.</p>}
          </div>
        </div>
      ))}
    </div>
  );
}
