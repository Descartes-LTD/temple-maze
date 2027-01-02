import { generateLevel, type LevelGeneratorSpec } from "../../src/core/levelGenerator";
import type { LevelDefinition } from "../../src/core/types";

/**
 * Test-only P0 arena fixture. It is generated once from a fixed seed, so the
 * layout is deterministic and reviewable, but its structure comes from the
 * same loopy maze generator used to bake the fixed campaign layouts.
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
 * Test-only large 43x43 maze fixture. The same seed reproduces the whole run
 * (layout, gems, item stands, key and hidden wall).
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
