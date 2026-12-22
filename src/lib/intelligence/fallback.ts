import type { CalibrationFile } from "./schemas";

/**
 * Used only when calibration.json fails validation, so audits still get a grade. Don't tune
 * scoring here: edit data/audit-intelligence/calibration.json.
 */
export const FALLBACK_CALIBRATION: CalibrationFile = {
  updatedAt: "2026-12-22",
  tiers: [
    { grade: "A+", min: 95 },
    { grade: "A", min: 88 },
    { grade: "B+", min: 80 },
    { grade: "B", min: 72 },
    { grade: "C+", min: 64 },
    { grade: "C", min: 55 },
    { grade: "D", min: 45 },
    { grade: "F", min: 0 },
  ],
  pillarWeights: { positioning: 25, hooks: 30, narrativeGap: 25, cadence: 20 },
  rubric: [
    { min: 85, max: 95, label: "category leader", detail: "category leader" },
    { min: 70, max: 84, label: "strong with fixable gaps", detail: "strong with fixable gaps" },
    { min: 50, max: 69, label: "average", detail: "average" },
    { min: 0, max: 49, label: "weak", detail: "weak" },
  ],
  thresholds: { gapSeverity: { high: 0.5, medium: 0.2 }, minBenchmarkPeers: 3, scoreColors: { good: 75, fair: 55 } },
  notes: "",
};
