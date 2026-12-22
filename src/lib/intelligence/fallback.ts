import type { CalibrationFile } from "./schemas";

/**
 * Used only when calibration.json fails validation, so audits still get a score. Don't tune
 * scoring here: edit data/audit-intelligence/calibration.json.
 */
export const FALLBACK_CALIBRATION: CalibrationFile = {
  updatedAt: "2026-12-22",
  tiers: [
    { label: "Elite", min: 90 },
    { label: "Strong", min: 75 },
    { label: "Competitive", min: 60 },
    { label: "Developing", min: 40 },
    { label: "Weak", min: 0 }
  ],
  pillarWeights: {
    reach: 20,
    engagement: 20,
    content: 20,
    replies: 20,
    affiliates: 20
  },
  measures: {
    reachRate: { zero: 0.002, full: 0.05, points: 14 },
    spikeShare: { zero: 0.65, full: 0.25, points: 6 },
    engagementRate: { zero: 0.002, full: 0.03, points: 12 },
    repliesPer1kViews: { zero: 0.05, full: 2, points: 8 },
    repostShare: { zero: 0.5, full: 0.1, points: 8 },
    hookPassRate: { zero: 0, full: 1, points: 6 },
    formatRoi: { zero: 0, full: 1, points: 6 },
    repliesPerDay: { zero: 0, full: 5, points: 8 },
    replyReach: { zero: 0.01, full: 0.25, points: 6 },
    externalReplyShare: { zero: 0, full: 0.6, points: 6 },
    activeAffiliates: { zero: 0, full: 2, points: 6 },
    amplifyingAffiliates: { zero: 0, full: 2, points: 10 },
    affiliateAudience: { zero: 0, full: 0.5, points: 4 }
  },
  findings: {
    repostShare: { medium: 0.25, high: 0.45 },
    spikeShare: { medium: 0.45, high: 0.6 },
    reachRate: { medium: 0.01, high: 0.005 },
    repliesPerDay: { medium: 1, high: 0.5 },
    externalReplyShare: { medium: 0.4, high: 0.2 },
    formatLift: { medium: 1.5, high: 2.5 }
  },
  thresholds: {
    gapSeverity: { high: 0.5, medium: 0.2 },
    minBenchmarkPeers: 3,
    minFormatPosts: 3,
    underusedFormatShare: 0.3,
    unknownRepliesFraction: 0.25,
    noAffiliatesFraction: 0.2
  },
  grokOnlyRubric: {
    tiers: [
      { grade: "A+", min: 95 },
      { grade: "A", min: 88 },
      { grade: "B+", min: 80 },
      { grade: "B", min: 72 },
      { grade: "C+", min: 64 },
      { grade: "C", min: 55 },
      { grade: "D", min: 45 },
      { grade: "F", min: 0 }
    ],
    pillarWeights: {
      positioning: 25,
      hooks: 30,
      narrativeGap: 25,
      cadence: 20
    },
    rubric: [
      {
        min: 85,
        max: 95,
        label: "category leader",
        detail: "category leader (clear positioning, consistently strong hooks, large engaged audience, owns its narratives)"
      },
      {
        min: 70,
        max: 84,
        label: "strong with fixable gaps",
        detail: "strong, established protocol with a few fixable gaps; well-known protocols with 100K+ followers and real engagement usually land 70-90"
      },
      {
        min: 50,
        max: 69,
        label: "average",
        detail: "average, generic or inconsistent"
      },
      {
        min: 0,
        max: 49,
        label: "weak",
        detail: "weak, unclear or mostly inactive"
      }
    ],
    scoreColors: { good: 75, fair: 55 }
  },
  notes: "Initial values, moved unchanged from code."
};
