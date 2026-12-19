import type { ExactMetrics } from "@/lib/audit/schema";

const fmt = (n: number | null, digits = 0) =>
  n == null ? "—" : n.toLocaleString("en-US", { maximumFractionDigits: digits, minimumFractionDigits: digits });
const pct = (n: number) => `${(n * 100).toFixed(2)}%`;

/** Phase 2: rendered only when report.metricsMode === "exact" and exactMetrics is present. */
export function ExactMetricsPanel({ metrics, target, competitor }: { metrics: ExactMetrics; target: string; competitor: string }) {
  const rows: Array<[string, string, string]> = [
    ["Followers", fmt(metrics.target.followers), fmt(metrics.competitor.followers)],
    ["Posts analysed", fmt(metrics.target.postsAnalyzed), fmt(metrics.competitor.postsAnalyzed)],
    ["Posts / week", fmt(metrics.target.postsPerWeek, 1), fmt(metrics.competitor.postsPerWeek, 1)],
    ["Avg likes", fmt(metrics.target.avgLikes, 1), fmt(metrics.competitor.avgLikes, 1)],
    ["Avg reposts", fmt(metrics.target.avgReposts, 1), fmt(metrics.competitor.avgReposts, 1)],
    ["Avg replies", fmt(metrics.target.avgReplies, 1), fmt(metrics.competitor.avgReplies, 1)],
    ["Avg views", fmt(metrics.target.avgViews), fmt(metrics.competitor.avgViews)],
    ["Engagement rate", pct(metrics.target.engagementRate), pct(metrics.competitor.engagementRate)],
    ["Reply share", pct(metrics.target.replyShare), pct(metrics.competitor.replyShare)],
  ];
  return (
    <div className="overflow-x-auto rounded-2xl border border-line bg-panel">
      <table className="w-full min-w-[480px] text-left text-sm">
        <thead className="font-mono text-[11px] uppercase tracking-widest text-muted">
          <tr className="border-b border-line">
            <th scope="col" className="px-5 py-3 font-medium">Metric</th>
            <th scope="col" className="px-5 py-3 font-medium">@{target}</th>
            <th scope="col" className="px-5 py-3 font-medium">@{competitor}</th>
          </tr>
        </thead>
        <tbody className="tabular-nums">
          {rows.map(([k, a, b]) => (
            <tr key={k} className="border-b border-line/60 last:border-0">
              <th scope="row" className="px-5 py-3 font-medium">{k}</th>
              <td className="px-5 py-3">{a}</td>
              <td className="px-5 py-3">{b}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
