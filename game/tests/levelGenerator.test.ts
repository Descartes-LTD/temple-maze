import { describe, expect, it } from "vitest";
import { campaignLevel, temples } from "../src/data/levels/campaign";
import { ITEM_STAND_COUNT, getMaxGradeFor } from "../src/core/config";
import { GameEngine } from "../src/core/engine";
import { bfsDistances, distanceFromMap, pointKey } from "../src/core/grid";
import { getCoinKeys, validateLevel } from "../src/core/level";
import { generateLevel } from "../src/core/levelGenerator";
import type { LevelDefinition, Point } from "../src/core/types";
import {
  DEBUG_ARENA_SPEC,
  createChallengeLevel,
  debugArena,
} from "../src/data/levels/debugArena";

function floorPoints(level: LevelDefinition): Point[] {
  const points: Point[] = [];
  for (let y = 0; y < level.grid.length; y += 1) {
    for (let x = 0; x < (level.grid[y]?.length ?? 0); x += 1) {
      if (level.grid[y]?.[x] === ".") points.push({ x, y });
    }
  }
  return points;
}

function neighborPoints(point: Point): Point[] {
  return [
    { x: point.x + 1, y: point.y },
    { x: point.x - 1, y: point.y },
    { x: point.x, y: point.y + 1 },
    { x: point.x, y: point.y - 1 },
  ];
}

function tileDegree(level: LevelDefinition, point: Point): number {
  const floor = new Set(floorPoints(level).map(pointKey));
  return neighborPoints(point).filter((neighbor) => floor.has(pointKey(neighbor))).length;
}

function analyze(level: LevelDefinition) {
  const floor = floorPoints(level);
  const set = new Set(floor.map(pointKey));
  let edgeCount = 0;
  let components = 0;
  const seen = new Set<string>();
  for (const point of floor) {
    if (set.has(pointKey({ x: point.x + 1, y: point.y }))) edgeCount += 1;
    if (set.has(pointKey({ x: point.x, y: point.y + 1 }))) edgeCount += 1;
    if (seen.has(pointKey(point))) continue;
    components += 1;
    const queue = [point];
    seen.add(pointKey(point));
    while (queue.length > 0) {
      const current = queue.pop() as Point;
      for (const next of neighborPoints(current)) {
        const key = pointKey(next);
        if (set.has(key) && !seen.has(key)) {
          seen.add(key);
          queue.push(next);
        }
      }
    }
  }
  return {
    floor: floor.length,
    junctions: floor.filter((point) => tileDegree(level, point) >= 3).length,
    deadEnds: floor.filter((point) => tileDegree(level, point) === 1).length,
    cycles: edgeCount - floor.length + components,
    components,
  };
}

function canAvoidRespawnPoints(level: LevelDefinition): boolean {
  const blocked = new Set(level.altars.map(pointKey));
  const reachable = bfsDistances(
    level.grid,
    level.start,
    (point) => level.grid[point.y]?.[point.x] === "." && !blocked.has(pointKey(point)),
  );
  for (const point of floorPoints(level)) {
    if (blocked.has(pointKey(point))) continue;
    if (distanceFromMap(reachable, point) < 0) return false;
  }
  return true;
}

// Check the carved tiles independently of the generator's coarse graph.
function verifyRoutes(level: LevelDefinition, expectedRewards: number) {
  const rewards = level.rewardSpots ?? [];
  expect(rewards).toHaveLength(expectedRewards);
  const ends = [...level.exitGates, ...rewards];
  const coins = getCoinKeys(level);
  const gems = new Set(level.gemSpawns.map(pointKey));
  const floor = new Set(floorPoints(level).map(pointKey));
  for (const point of ends) {
    const key = pointKey(point);
    expect(coins.has(key) || gems.has(key)).toBe(false);
    expect(tileDegree(level, point)).toBe(1);
    floor.delete(key);
  }
  const routes = new Map<string, string[]>();
  for (const p of floorPoints(level)) {
    if (floor.has(pointKey(p))) {
      routes.set(pointKey(p), neighborPoints(p).map(pointKey).filter((k) => floor.has(k)));
    }
  }
  // Removing any one occupied tile must leave all other route tiles connected.
  for (const blocked of floor) {
    const start = routes.get(blocked)![0];
    const seen = new Set([start]);
    for (const p of seen) {
      for (const next of routes.get(p)!) if (next !== blocked) seen.add(next);
    }
    if (seen.size !== floor.size - 1) throw new Error(`${level.id}: no detour around ${blocked}`);
  }
}

describe("procedural maze generator", () => {
  it("builds the P0 debug arena as a large, loopy, valid 31x31 maze", () => {
    expect(validateLevel(debugArena)).toEqual({ ok: true, errors: [] });
    expect(debugArena.grid).toHaveLength(31);
    expect(debugArena.grid[0]).toHaveLength(31);

    const metrics = analyze(debugArena);
    expect(metrics.floor).toBeGreaterThanOrEqual(300);
    expect(metrics.junctions).toBeGreaterThanOrEqual(35);
    expect(metrics.cycles).toBeGreaterThanOrEqual(20);
    expect(metrics.components).toBe(1);
    expect(metrics.deadEnds).toBe(debugArena.exitGates.length);
    verifyRoutes(debugArena, 0);
    expect(getCoinKeys(debugArena).size).toBeGreaterThanOrEqual(250);
    expect(canAvoidRespawnPoints(debugArena)).toBe(true);

    for (const treasure of debugArena.treasureSpots) {
      expect(tileDegree(debugArena, treasure)).toBeGreaterThanOrEqual(2);
    }
  });

  it("keeps mandatory pickups on loops and stocks each optional alcove on every difficulty", () => {
    for (const [index, temple] of temples.entries()) {
      for (const difficulty of ["normal", "hard", "challenge"] as const) {
        const level = campaignLevel(temple, difficulty, 31 + index);
        if (difficulty !== "challenge") {
          expect(analyze(level).cycles).toBeGreaterThanOrEqual([12, 16, 20, 24, 28][index]);
        }
        verifyRoutes(level, difficulty === "challenge" ? 1 : [0, 1, 1, 2, 2][index]);
        expect(canAvoidRespawnPoints(level)).toBe(true);
        for (const seed of [0, 31, 12345]) {
          const game = new GameEngine(level, { difficulty, seed });
          expect(game.itemStands.size).toBe(ITEM_STAND_COUNT[difficulty]);
          expect([...game.itemStands.values()].some((s) => !s.reward && s.type === "petrify")).toBe(true);
          for (const [i, p] of (level.rewardSpots ?? []).entries()) {
            expect(game.itemStands.get(pointKey(p))).toEqual({
              reward: true,
              type: i === 0 ? "smoke" : "phase",
              grade: Math.min(3, getMaxGradeFor(difficulty, level.levelNumber)),
            });
          }
        }
      }
    }
  });

  it("keeps the last row and column on loops even for a non-standard size", () => {
    const level = generateLevel({ ...DEBUG_ARENA_SPEC, width: 32, height: 34, rewardAlcoves: 2 });
    verifyRoutes(level, 2);
  });

  it("is deterministic for a seed and varies the challenge maze by seed", () => {
    const a = createChallengeLevel(12345);
    const b = createChallengeLevel(12345);
    const c = createChallengeLevel(12346);
    expect(a).toEqual(b);
    expect(c.grid).not.toEqual(a.grid);
    expect(a.grid).toHaveLength(43);
    expect(a.grid[0]).toHaveLength(43);
    expect(validateLevel(a).ok).toBe(true);
    expect(validateLevel(c).ok).toBe(true);

    const metrics = analyze(a);
    expect(metrics.floor).toBeGreaterThanOrEqual(620);
    expect(metrics.junctions).toBeGreaterThanOrEqual(85);
    expect(metrics.cycles).toBeGreaterThanOrEqual(65);
    expect(metrics.components).toBe(1);
    expect(getCoinKeys(a).size).toBeGreaterThanOrEqual(560);
    expect(canAvoidRespawnPoints(a)).toBe(true);
    expect(a.levelNumber).toBe(5);
  });

  it("can initialise and replay the same generated challenge run", () => {
    const seed = 202603;
    const a = new GameEngine(createChallengeLevel(seed), { difficulty: "challenge", seed });
    const b = new GameEngine(createChallengeLevel(seed), { difficulty: "challenge", seed });
    expect(a.player.tile).toEqual(b.player.tile);
    expect(a.keyTile).toEqual(b.keyTile);
    expect(a.hiddenWallTile).toEqual(b.hiddenWallTile);
    expect([...a.itemStands.entries()]).toEqual([...b.itemStands.entries()]);
    expect(a.guardians).toHaveLength(4);
    expect(a.gems.size).toBe(8);
    expect(a.itemStands.size).toBe(4);
    expect(a.totalCoins).toBe(getCoinKeys(a.level).size);
    expect(a.totalCoins).toBeGreaterThan(550);
  });

  it("keeps producing valid challenge mazes across many seeds", () => {
    for (const seed of [0, 1, 2, 3, 7, 11, 42, 99, 202601, 0xdeadbeef]) {
      const level = createChallengeLevel(seed);
      verifyRoutes(level, 1);
      const result = validateLevel(level);
      expect(result, `seed ${seed}: ${result.errors.join("; ")}`).toEqual({ ok: true, errors: [] });
      expect(canAvoidRespawnPoints(level)).toBe(true);
      expect(level.treasureSpots.length).toBeGreaterThanOrEqual(4);
      expect(level.treasureSpots.length).toBeLessThanOrEqual(6);
      expect(level.hiddenWallCandidates.length).toBeGreaterThanOrEqual(4);
      expect(level.hiddenWallCandidates.length).toBeLessThanOrEqual(8);
    }
  });

  it("scales up with map size for the future fixed campaign generator", () => {
    const sizes = [23, 27, 31, 35, 39, 43];
    const floors: number[] = [];
    for (const size of sizes) {
      const treasureSpotCount = size <= 27 ? 4 : size <= 35 ? 5 : 6;
      const level = generateLevel({
        ...DEBUG_ARENA_SPEC,
        seed: 202602,
        width: size,
        height: size,
        treasureSpotCount,
      });
      expect(validateLevel(level), `${size}x${size}`).toEqual({ ok: true, errors: [] });
      expect(canAvoidRespawnPoints(level)).toBe(true);
      floors.push(analyze(level).floor);
    }
    expect(floors).toEqual([...floors].sort((a, b) => a - b));
    expect(floors[floors.length - 1]).toBeGreaterThan(floors[0] as number);
  });
});
