import { generateLevel, type LevelGeneratorSpec } from "../../core/levelGenerator";
import type { LevelDefinition } from "../../core/types";

/**
 * P0 debug arena. It is generated once from a fixed seed, so the layout is
 * deterministic and reviewable, but its structure comes from the same loopy
 * maze generator used to bake the fixed campaign layouts.
 */
export const DEBUG_ARENA_SPEC: LevelGeneratorSpec = {
  seed: 20260731,
  width: 31,
  height: 31,
  levelNumber: 1,
  id: "debug-arena-01",
  theme: "debug",
  nameKey: "level.debug.name",
  baseParams: {
    detectRange: 4,
    chaseRange: 9,
    guardianSpeed: 0.72,
    parTimeSeconds: 120,
  },
  extraLoopRatio: 0.65,
  treasureSpotCount: 6,
  itemCandidateCount: 12,
  hiddenWallCandidateCount: 6,
};

export const debugArena: LevelDefinition = generateLevel(DEBUG_ARENA_SPEC);

/**
 * P0 challenge profile: every run generates a large 43x43 maze from the run
 * seed. The same function with the same seed reproduces the whole run
 * (layout, gems, item stands, key and hidden wall). This sandbox stays
 * separate from the five campaign Challenge profiles in balance.ts.
 */
export function createChallengeLevel(seed: number): LevelDefinition {
  return generateLevel({
    seed,
    width: 43,
    height: 43,
    levelNumber: 5,
    id: "challenge-random",
    theme: "challenge",
    nameKey: "level.challengeRandom.name",
    baseParams: {
      detectRange: 4,
      chaseRange: 9,
      guardianSpeed: 0.72,
      parTimeSeconds: 420,
    },
    extraLoopRatio: 0.7,
    rewardAlcoves: 1,
    treasureSpotCount: 6,
    itemCandidateCount: 12,
    hiddenWallCandidateCount: 6,
  });
}
