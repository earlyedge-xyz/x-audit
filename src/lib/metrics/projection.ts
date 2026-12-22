import type { AccountMetrics } from "./types";

// Separate from benchmark.ts because the browser runs this, and that file loads the peer data.
const MONTH_WEEKS = 4.3;

function monthlyReach(postsPerWeek: number, repliesPerDay: number, m: AccountMetrics): number {
  return postsPerWeek * MONTH_WEEKS * (m.medianViews ?? 0) + repliesPerDay * 30 * (m.medianReplyViews ?? 0);
}

/** What-if projection for the sliders: monthly views at the chosen rhythm, and the change vs today. */
export function projectReach(m: AccountMetrics, o: { postsPerWeek: number; repliesPerDay: number }): { monthlyViews: number; deltaVsToday: number } {
  const monthlyViews = monthlyReach(o.postsPerWeek, o.repliesPerDay, m);
  return { monthlyViews, deltaVsToday: monthlyViews - monthlyReach(m.postsPerWeek, m.repliesPerDay ?? 0, m) };
}
