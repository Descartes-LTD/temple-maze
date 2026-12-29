import type { Difficulty, LevelBaseParams, LevelDefinition } from "../../core/types";
import type { LevelGeneratorSpec } from "../../core/levelGenerator";

export const temples = ["qin", "inca", "egypt", "angkor", "atlantis"] as const;
export type Temple = (typeof temples)[number];
export const modes: Difficulty[] = ["normal", "hard", "challenge"];
export const numberOf = (id: Temple) => temples.indexOf(id) + 1;
export const mapSize = (id: Temple, mode: Difficulty) => (mode === "challenge" ? 43 : 19 + 4 * numberOf(id));

// Base values, before difficulty multipliers. Only Challenge awards a time bonus.
type Tuning = [detect: number, chase: number, speed: number, par: number];
const fixed: Record<Temple, Tuning> = {
  qin: [4, 9, 0.72, 135],
  inca: [5, 11, 0.77, 180],
  egypt: [5, 12, 0.8, 225],
  angkor: [6, 13, 0.815, 270],
  atlantis: [6, 14, 0.83, 315],
};
const challenge: Record<Temple, Tuning> = {
  qin: [4, 9, 0.72, 525],
  inca: [4, 10, 0.74, 530],
  egypt: [5, 11, 0.755, 535],
  angkor: [5, 12, 0.77, 540],
  atlantis: [5, 13, 0.78, 545],
};

export function parameters(id: Temple, mode: Difficulty): LevelBaseParams {
  const [detectRange, chaseRange, guardianSpeed, parTimeSeconds] =
    mode === "challenge" ? challenge[id] : fixed[id];
  return { detectRange, chaseRange, guardianSpeed, parTimeSeconds };
}

// Keep the original altar clearance independent of subsequent AI tuning.
export function layoutSpec(id: Temple, mode: Difficulty, seed: number): LevelGeneratorSpec {
  const n = numberOf(id);
  const random = mode === "challenge";
  const size = mapSize(id, mode);
  return {
    id,
    theme: id,
    nameKey: "temple." + id,
    levelNumber: n as LevelDefinition["levelNumber"],
    seed: random ? seed : 202602 + n,
    width: size,
    height: size,
    treasureSpotCount: random ? 6 : [4, 4, 5, 5, 6][n - 1],
    rewardAlcoves: random ? 1 : n === 1 ? 0 : n <= 3 ? 1 : 2,
    extraLoopRatio: random ? 0.7 : 0.65,
    itemCandidateCount: 12,
    hiddenWallCandidateCount: 6,
    baseParams: { ...parameters(id, mode), detectRange: 3 + n },
  };
}
