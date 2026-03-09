import { CONFIG } from "../utils/config";
import { PoUWScore } from "../utils/types";

/**
 * Computes the PoUW score for a worker node.
 *
 * S_i = alpha * (validTasks / totalTasks) + beta * (volume / maxVolume) + gamma * (uptime / maxUptime)
 *
 * Score determines sequencer election probability: top-k nodes by score
 * form the BFT sequencer committee each epoch.
 */
export function computePoUWScore(
  validTasks: number,
  totalTasks: number,
  computeVolume: number,
  maxComputeVolume: number,
  uptimeRatio: number,
): number {
  if (totalTasks === 0 || maxComputeVolume === 0) return 0;

  const validityRate = validTasks / totalTasks;
  const volumeRate = computeVolume / maxComputeVolume;

  return (
    CONFIG.POUW_ALPHA * validityRate +
    CONFIG.POUW_BETA * volumeRate +
    CONFIG.POUW_GAMMA * uptimeRatio
  );
}

/**
 * Elect the sequencer committee for the current epoch.
 * Returns the top-k nodes by PoUW score.
 */
export function electCommittee(
  candidates: PoUWScore[],
  k: number = CONFIG.SEQUENCER_COMMITTEE_SIZE,
): PoUWScore[] {
  const sorted = [...candidates].sort((a, b) => b.score - a.score);
  return sorted.slice(0, Math.min(k, sorted.length));
}

/**
 * Update PoUW scores for all candidates given current network stats.
 */
export function updateAllScores(candidates: PoUWScore[]): PoUWScore[] {
  const maxVolume = Math.max(...candidates.map((c) => c.computeVolume), 1);

  return candidates.map((c) => ({
    ...c,
    score: computePoUWScore(
      c.validTasks,
      c.totalTasks,
      c.computeVolume,
      maxVolume,
      c.uptimeRatio,
    ),
  }));
}

/**
 * Check if a node should be slashed based on its performance.
 * Returns true if validity rate drops below threshold.
 */
export function shouldSlash(
  validTasks: number,
  totalTasks: number,
  minValidityRate: number = 0.5,
): boolean {
  if (totalTasks < 10) return false; // grace period
  return validTasks / totalTasks < minValidityRate;
}
