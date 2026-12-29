import { TRAINING_TRIAL_COUNT } from "./config";
import type { Border, Difficulty, RunResult } from "./types";

// Bump when generation, supply, timing or scoring changes invalidate comparisons.
export const CHALLENGE_RULES_VERSION = "0.8";

export interface LevelProgress {
  bestStars: number;
  border: Border;
  /** Fixed maps only. Challenge scores are scoped to the run seed. */
  bestScore: number;
  keyStored: boolean;
  relicObtained: boolean;
}

export interface ProgressData {
  version: number;
  records: Record<string, LevelProgress>;
  challengeScores: Record<string, number>;
  trainingCompleted: boolean[];
}

export interface RunStartState {
  carriedKey: boolean;
  relicAlreadyObtained: boolean;
}

const defaultRecord = (): LevelProgress => ({
  bestStars: 0,
  border: "none",
  bestScore: 0,
  keyStored: false,
  relicObtained: false,
});

export function defaultProgress(): ProgressData {
  return {
    version: 2,
    records: {},
    challengeScores: {},
    trainingCompleted: Array.from({ length: TRAINING_TRIAL_COUNT }, () => false),
  };
}

export function progressKey(difficulty: Difficulty, levelId: string): string {
  return `${difficulty}:${levelId}`;
}

export function getLevelRecord(progress: ProgressData, difficulty: Difficulty, levelId: string): LevelProgress {
  return progress.records[progressKey(difficulty, levelId)] ?? defaultRecord();
}

/**
 * Challenge scores are seed-scoped: a new map from the same or another seed
 * must never overwrite a score earned on a different map. Stars, borders,
 * keys and relics remain per difficulty × temple, as documented in 03/08.
 */
export function challengeKey(levelId: string, seed: number): string {
  return `${CHALLENGE_RULES_VERSION}:${levelId}:${seed}`;
}

export function getChallengeBestScore(progress: ProgressData, levelId: string, seed: number): number | undefined {
  return progress.challengeScores[challengeKey(levelId, seed)];
}

/**
 * The key only persists between runs after a successful clear (silver border);
 * it disappears when used. A relic is permanent after a successful clear.
 */
export function getRunStartState(progress: ProgressData, difficulty: Difficulty, levelId: string): RunStartState {
  const record = getLevelRecord(progress, difficulty, levelId);
  return {
    carriedKey: record.keyStored && !record.relicObtained,
    relicAlreadyObtained: record.relicObtained,
  };
}

/**
 * Applies a finished run to a copy of the progress.
 *
 * - Failed runs never grant stars/borders and never overwrite existing records.
 * - A carried key survives a failure unless it was consumed.
 * - A key found and/or relic obtained during a failed run is lost.
 * - Training runs are a complete no-op for progression.
 */
export function applyRunResult(
  progress: ProgressData,
  difficulty: Difficulty,
  levelId: string,
  result: RunResult,
  options?: { training?: boolean },
): ProgressData {
  if (options?.training || result.training) {
    return structuredClone(progress);
  }

  const next = structuredClone(progress);
  const key = progressKey(difficulty, levelId);
  const record = next.records[key] ?? defaultRecord();
  next.records[key] = record;

  if (result.status === "cleared") {
    record.bestStars = Math.max(record.bestStars, result.stars);
    if (difficulty === "challenge") {
      const scoreKey = challengeKey(levelId, result.seed);
      next.challengeScores[scoreKey] = Math.max(next.challengeScores[scoreKey] ?? 0, result.score);
    } else {
      record.bestScore = Math.max(record.bestScore, result.score);
    }

    const relicObtained =
      record.relicObtained || result.relicObtainedBeforeRun || result.relicAcquiredThisRun;
    record.relicObtained = relicObtained;

    if (relicObtained) {
      // A relic implies the key was consumed (or was already consumed earlier).
      record.keyStored = false;
    } else {
      record.keyStored = result.keyHeld;
    }

    // Spending a saved key can remove the key, never the earned silver border.
    if (relicObtained) record.border = "gold";
    else if (record.keyStored) record.border = "silver";
  } else {
    // failure: the carried key survives only if it was not consumed.
    record.keyStored = result.carriedKeyAtStart && !result.keyConsumed;
    // relicObtained and border are deliberately untouched; a relic acquired
    // during a failed run is lost by rule.
  }

  return next;
}

export function markTrainingCompleted(progress: ProgressData, trialIndex: number, completed = true): ProgressData {
  if (trialIndex < 0 || trialIndex >= progress.trainingCompleted.length) return structuredClone(progress);
  const next = structuredClone(progress);
  next.trainingCompleted[trialIndex] = completed;
  return next;
}
