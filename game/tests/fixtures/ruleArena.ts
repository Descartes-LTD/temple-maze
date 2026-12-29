import type { LevelDefinition } from "../../src/core/types";

/**
 * Small hand-built fixture used by rule-level unit tests. It is intentionally
 * separate from the generated P0 debug arena so rule tests stay stable while
 * maze generation and campaign content evolve.
 */
export const ruleArena: LevelDefinition = {
  id: "rule-arena-01",
  levelNumber: 1,
  theme: "test",
  nameKey: "level.debug.name",
  grid: [
    "########.########",
    "#...####.####...#",
    "#....###.###....#",
    "#..#####.######.#",
    "#.######.######.#",
    "#.####.....####.#",
    "#.######.#.####.#",
    ".................",
    "#..#####.#####..#",
    "#.######.######.#",
    "#.######.######.#",
    "#.##......##....#",
    "#..####..######.#",
    "####.....########",
    "########.########",
  ],
  start: { x: 8, y: 13 },
  altars: [
    { x: 2, y: 2 },
    { x: 14, y: 2 },
    { x: 2, y: 8 },
    { x: 14, y: 8 },
  ],
  treasureSpots: [
    { x: 6, y: 7 },
    { x: 10, y: 7 },
    { x: 8, y: 5 },
    { x: 8, y: 11 },
  ],
  hiddenWallCandidates: [
    { x: 4, y: 3 },
    { x: 12, y: 3 },
    { x: 4, y: 10 },
    { x: 12, y: 10 },
  ],
  gemSpawns: [
    { x: 3, y: 1, grade: 0 },
    { x: 13, y: 1, grade: 0 },
    { x: 7, y: 5, grade: 0 },
    { x: 9, y: 11, grade: 0 },
    { x: 1, y: 4, grade: 1 },
    { x: 15, y: 4, grade: 1 },
    { x: 8, y: 9, grade: 1 },
    { x: 8, y: 7, grade: 2 },
  ],
  itemCandidates: [
    { x: 1, y: 1 },
    { x: 15, y: 1 },
    { x: 1, y: 5 },
    { x: 15, y: 5 },
    { x: 6, y: 5 },
    { x: 10, y: 5 },
    { x: 1, y: 12 },
    { x: 15, y: 12 },
    { x: 6, y: 11 },
  ],
  exitGates: [
    { x: 8, y: 0 },
    { x: 8, y: 14 },
    { x: 0, y: 7 },
    { x: 16, y: 7 },
  ],
  baseParams: {
    detectRange: 4,
    chaseRange: 9,
    guardianSpeed: 0.72,
    parTimeSeconds: 120,
  },
};
