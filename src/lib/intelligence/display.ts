import calibrationJson from "../../../data/audit-intelligence/calibration.json";
import type { CalibrationFile } from "./schemas";

/**
 * The few calibration values the browser draws with. Read straight from the file (no zod, no
 * peer data in the bundle); CI has validated it. Scoring itself uses `calibration` from the index.
 */
export const displayTiers = calibrationJson.tiers as CalibrationFile["tiers"];
export const displayWeights = calibrationJson.pillarWeights;
export const spikeWarning = calibrationJson.findings.spikeShare.medium;
const { good, fair } = calibrationJson.grokOnlyRubric.scoreColors;

export function scoreTone(score: number): "good" | "fair" | "poor" {
  if (score >= good) return "good";
  return score >= fair ? "fair" : "poor";
}
