import type { BenchmarkRow } from "@/lib/audit/schema";

export function BenchmarkTable({ rows, target, competitor }: { rows: BenchmarkRow[]; target: string; competitor: string }) {
  const wins = rows.filter((r) => r.winner === "you").length;
  const losses = rows.filter((r) => r.winner === "competitor").length;
  return (
    <div className="overflow-hidden rounded-2xl border border-line bg-panel">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-3 text-sm">
        <span className="text-muted">
          You win <span className="font-semibold text-accent">{wins}</span> · @{competitor} wins{" "}
          <span className="font-semibold text-danger">{losses}</span> · Ties {rows.length - wins - losses}
        </span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] text-left text-sm">
          <thead className="font-mono text-[11px] uppercase tracking-widest text-muted">
            <tr className="border-b border-line">
              <th scope="col" className="px-5 py-3 font-medium">Dimension</th>
              <th scope="col" className="px-5 py-3 font-medium">You · @{target}</th>
              <th scope="col" className="px-5 py-3 font-medium">@{competitor}</th>
              <th scope="col" className="px-5 py-3 font-medium">Winning</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i} className="border-b border-line/60 last:border-0 align-top">
                <th scope="row" className="px-5 py-4 font-medium text-neutral-100">{r.dimension}</th>
                <td className={`px-5 py-4 ${r.winner === "you" ? "text-white" : "text-neutral-400"}`}>{r.you}</td>
                <td className={`px-5 py-4 ${r.winner === "competitor" ? "text-white" : "text-neutral-400"}`}>{r.competitor}</td>
                <td className="px-5 py-4">
                  <span
                    className={
                      "inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 font-mono text-[11px] font-semibold " +
                      (r.winner === "you"
                        ? "bg-accent text-accent-ink"
                        : r.winner === "competitor"
                          ? "bg-danger/15 text-danger"
                          : "bg-line text-neutral-300")
                    }
                  >
                    {r.winner === "you" ? "You" : r.winner === "competitor" ? `@${competitor}` : "Tie"}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
