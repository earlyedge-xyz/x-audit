import calibrationJson from "../../../data/audit-intelligence/calibration.json";

const { good, fair } = calibrationJson.thresholds.scoreColors;

/** Browser-safe (no zod, no peer data): which colour band a score falls in. */
export function scoreTone(score: number): "good" | "fair" | "poor" {
  if (score >= good) return "good";
  return score >= fair ? "fair" : "poor";
}
