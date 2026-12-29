import { describe, expect, it } from "vitest";
import { GEM_VALUES, pickRunSeed } from "../src/core/config";
import { GameEngine } from "../src/core/engine";
import { neighbor, OPPOSITE_DIRECTION, pointKey } from "../src/core/grid";
import { ruleArena } from "./fixtures/ruleArena";
import type { Difficulty, Point, RunOptions } from "../src/core/types";

type EngineHooks = {
  handlePlayerEnterTile(): void;
  resolveCatches(): void;
};

const hooks = (engine: GameEngine): EngineHooks => engine as unknown as EngineHooks;

function makeEngine(difficulty: Difficulty = "normal", seed = 1001, overrides: Partial<RunOptions> = {}): GameEngine {
  return new GameEngine(ruleArena, { difficulty, seed, ...overrides });
}

function parseTile(key: string): Point {
  const [x, y] = key.split(",").map(Number);
  return { x: x as number, y: y as number };
}

function setPlayerTile(engine: GameEngine, point: Point): void {
  engine.player.tile = { ...point };
  engine.player.moveDir = null;
  engine.player.stepAcc = 0;
}

/** Removes every coin except one and leaves no gems; then collects that last coin. */
function collectLastCoinButOne(engine: GameEngine): string {
  const keep = [...engine.coins][0] as string;
  for (const key of [...engine.coins]) {
    if (key !== keep) engine.coins.delete(key);
  }
  engine.gems.clear();
  setPlayerTile(engine, parseTile(keep));
  hooks(engine).handlePlayerEnterTile();
  return keep;
}

/** Removes every gem except one and leaves no coins; then collects that last gem. */
function collectLastGemButOne(engine: GameEngine): { key: string; grade: number } {
  const keep = [...engine.gems.entries()][0] as [string, number];
  for (const key of [...engine.coins]) engine.coins.delete(key);
  engine.gems.clear();
  engine.gems.set(keep[0], keep[1]);
  setPlayerTile(engine, parseTile(keep[0]));
  hooks(engine).handlePlayerEnterTile();
  return { key: keep[0], grade: keep[1] };
}

function makeFinalFrenzyEngine(): GameEngine {
  const engine = makeEngine();
  collectLastCoinButOne(engine);
  return engine;
}

function exitNow(engine: GameEngine): void {
  if (!engine.exitGate) throw new Error("exitGate was not selected");
  setPlayerTile(engine, engine.exitGate);
  hooks(engine).handlePlayerEnterTile();
}

describe("final frenzy trigger and exit", () => {
  it("resolves an expired control overlap before moving off the tile", () => {
    const engine = makeEngine();
    const red = engine.guardians[0];
    red.tile = { ...engine.player.tile };
    red.condition = "phase";
    red.conditionEndsAt = 1 / 60;
    engine.player.moveDir = "up";
    engine.player.stepAcc = 0.99;
    engine.tick(1 / 60);
    expect(engine.player.dolls).toBe(1);
    expect(engine.usedDoll).toBe(true);
  });

  it("collects the last coin before a new contact and disables dolls immediately", () => {
    const engine = makeEngine();
    engine.gems.clear();
    for (const coin of engine.coins) if (coin !== "8,12") engine.coins.delete(coin);
    engine.guardians[0].tile = { x: 8, y: 12 };
    engine.player.moveDir = "up";
    engine.player.stepAcc = 0.99;
    engine.tick(1 / 60);
    expect(engine.exitOpen).toBe(true);
    expect(engine.player.dolls).toBe(2);
    expect(engine.result).toMatchObject({ status: "failed", coinScore: 10, stars: 0 });
  });

  it("clears on entering the open gate even if a guardian is there", () => {
    const engine = makeFinalFrenzyEngine();
    const gate = engine.exitGate!;
    const direction = gate.x === 0 ? "left" : gate.y === 0 ? "up" : gate.x === 16 ? "right" : "down";
    engine.player.tile = neighbor(gate, OPPOSITE_DIRECTION[direction]);
    engine.player.moveDir = direction;
    engine.player.stepAcc = 0.99;
    engine.guardians[0].tile = { ...gate };
    engine.tick(1 / 60);
    expect(engine.status).toBe("cleared");
  });

  it("triggers when the last coin (not gem) is collected", () => {
    const engine = makeEngine();
    expect(engine.finalFrenzy).toBe(false);
    collectLastCoinButOne(engine);
    expect(engine.finalFrenzy).toBe(true);
    expect(engine.exitOpen).toBe(true);
    expect(engine.exitGate).not.toBeNull();
    expect(engine.coins.size).toBe(0);
    expect(engine.gems.size).toBe(0);
    expect(engine.guardians.every((guardian) => guardian.behavior === "frenzy")).toBe(true);
  });

  it("triggers when the last gem (not coin) is collected", () => {
    const engine = makeEngine();
    const gem = collectLastGemButOne(engine);
    expect(engine.finalFrenzy).toBe(true);
    expect(engine.exitOpen).toBe(true);
    expect(engine.exitGate).not.toBeNull();
    expect(engine.gems.size).toBe(0);
    expect(engine.coins.size).toBe(0);
    expect(engine.gemScore).toBe((GEM_VALUES[gem.grade] ?? 0));
  });

  it("invalidates decoy dolls after the final-frenzy trigger", () => {
    const engine = makeFinalFrenzyEngine();
    const red = engine.guardians[0]!;
    red.condition = "normal";
    red.behavior = "frenzy";
    red.tile = { ...engine.player.tile };
    engine.player.invulnerableUntil = 0;

    hooks(engine).resolveCatches();
    expect(engine.status).toBe("failed");
    expect(engine.usedDoll).toBe(false);
    expect(engine.player.dolls).toBe(2);
    expect(engine.result?.status).toBe("failed");
    expect(engine.result?.stars).toBe(0);
  });

  it("uses a decoy doll before final frenzy and teleports safely", () => {
    const engine = makeEngine();
    const red = engine.guardians[0]!;
    const original = { ...engine.player.tile };
    red.condition = "normal";
    red.tile = { ...original };
    hooks(engine).resolveCatches();

    expect(engine.status).toBe("playing");
    expect(engine.usedDoll).toBe(true);
    expect(engine.player.dolls).toBe(1);
    expect(engine.player.invulnerableUntil).toBeGreaterThan(0);
    expect(engine.player.tile).not.toEqual(original);
  });

  it("clears when stepping on the opened exit gate and awards clear/no-doll stars", () => {
    const engine = makeFinalFrenzyEngine();
    exitNow(engine);
    expect(engine.status).toBe("cleared");
    expect(engine.result?.status).toBe("cleared");
    expect(engine.result?.stars).toBe(2);
    expect(engine.result?.killBeforeFrenzy).toBe(false);
    expect(engine.result?.border).toBe("none");
    expect(engine.result?.score).toBe(engine.coinScore + engine.gemScore + engine.shatterScore + engine.relicScore);
  });

  it("awards the kill star only for a shatter before final frenzy", () => {
    const engine = makeEngine();
    const red = engine.guardians[0]!;
    red.tile = { x: 8, y: 12 };
    red.condition = "petrify";
    red.conditionEndsAt = 10;
    expect(engine.useHammer()).toBe(true);
    expect(engine.killBeforeFrenzy).toBe(true);

    collectLastCoinButOne(engine);
    exitNow(engine);
    expect(engine.result?.stars).toBe(3);
  });

  it("fails when no dolls remain", () => {
    const engine = makeEngine();
    engine.player.dolls = 0;
    const red = engine.guardians[0]!;
    red.condition = "normal";
    red.tile = { ...engine.player.tile };
    hooks(engine).resolveCatches();
    expect(engine.status).toBe("failed");
    expect(engine.usedDoll).toBe(false);
    expect(engine.result?.stars).toBe(0);
  });
});

describe("challenge mode and run-start state", () => {
  it("keeps supply stable across progress and makes a pre-frenzy shatter possible on replays", () => {
    for (const difficulty of ["normal", "hard", "challenge"] as const) {
      for (const seed of [0, 5, 8, 11, 42, 1001]) {
        const fresh = makeEngine(difficulty, seed);
        const carried = makeEngine(difficulty, seed, { carriedKey: true });
        const replay = makeEngine(difficulty, seed, { relicAlreadyObtained: true });
        expect(carried.hiddenWallTile).toEqual(fresh.hiddenWallTile);
        expect(carried.itemStands).toEqual(fresh.itemStands);
        expect(replay.itemStands).toEqual(fresh.itemStands);
        expect([...replay.itemStands.values()].some(s => s.type === "petrify")).toBe(true);
      }
    }
  });

  it("reproduces key/hidden-wall/item stands for the same challenge run seed", () => {
    const seed = pickRunSeed(() => 0.42);
    const a = makeEngine("challenge", seed);
    const b = makeEngine("challenge", seed);
    expect(a.keyTile).toEqual(b.keyTile);
    expect(a.hiddenWallTile).toEqual(b.hiddenWallTile);
    expect([...a.itemStands.entries()]).toEqual([...b.itemStands.entries()]);
    expect(a.itemStands.size).toBe(4);
    expect(a.difficultyConfig.itemSlots).toBe(2);
  });

  it("choosing a new run seed rerolls from the supplied random source", () => {
    const first = pickRunSeed(() => 0.25);
    const second = pickRunSeed(() => 0.75);
    expect(first).not.toBe(second);
    expect(pickRunSeed(() => 0.25)).toBe(first);
  });

  it("honours carried key and already obtained relic state at run start", () => {
    const carried = makeEngine("normal", 1, { carriedKey: true });
    expect(carried.keyHeld).toBe(true);
    expect(carried.carriedKeyAtStart).toBe(true);
    expect(carried.keyTile).toBeNull();
    expect(carried.hiddenWallTile).not.toBeNull();

    const relicDone = makeEngine("normal", 1, { relicAlreadyObtained: true });
    expect(relicDone.relicAlreadyObtained).toBe(true);
    expect(relicDone.keyHeld).toBe(false);
    expect(relicDone.keyTile).toBeNull();
    expect(relicDone.hiddenWallTile).toBeNull();
  });

  it("challenge scoring applies gem x3, time bonus and no-damage bonus", () => {
    const seed = pickRunSeed(() => 0.42);
    const engine = makeEngine("challenge", seed);
    const gem = collectLastGemButOne(engine);
    expect(engine.finalFrenzy).toBe(true);
    expect(engine.gemScore).toBe((GEM_VALUES[gem.grade] ?? 0) * 3);

    exitNow(engine);
    const result = engine.result;
    expect(result).not.toBeNull();
    if (!result) return;
    expect(result.status).toBe("cleared");
    expect(result.timeBonus).toBeCloseTo(ruleArena.baseParams.parTimeSeconds * 10);
    expect(result.noDamageBonus).toBe(1000);
    expect(result.score).toBe(
      result.coinScore + result.gemScore + result.shatterScore + result.relicScore + result.timeBonus + result.noDamageBonus,
    );
    expect(result.challengeScore).toBe(result.score);
    expect(result.stars).toBe(2);
    expect(pointKey(engine.player.tile)).not.toBe("");
  });

  it("marks training runs in their result without touching progression", () => {
    const engine = makeEngine("normal", 1001, { training: true });
    collectLastCoinButOne(engine);
    exitNow(engine);
    expect(engine.training).toBe(true);
    expect(engine.result?.training).toBe(true);
  });
});
