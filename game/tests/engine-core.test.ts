import { describe, expect, it } from "vitest";
import {
  ALL_DIRECTIONS,
  isFloor,
  neighbor,
  OPPOSITE_DIRECTION,
  pointKey,
  pointsEqual,
} from "../src/core/grid";
import { GameEngine } from "../src/core/engine";
import { ruleArena } from "./fixtures/ruleArena";
import type { RunOptions } from "../src/core/types";

function makeEngine(overrides: Partial<RunOptions> = {}): GameEngine {
  return new GameEngine(ruleArena, {
    difficulty: "normal",
    seed: 1001,
    ...overrides,
  });
}

function tickFor(engine: GameEngine, seconds: number, dt = 1 / 60): void {
  const steps = Math.ceil(seconds / dt);
  for (let i = 0; i < steps; i += 1) {
    if (engine.status !== "playing") break;
    engine.tick(dt);
  }
}

describe("engine movement", () => {
  it("initialises the rule fixture with expected counts and no duplicates", () => {
    const engine = makeEngine();
    expect(engine.player.tile).toEqual({ x: 8, y: 13 });
    expect(engine.guardians).toHaveLength(4);
    expect(engine.gems.size).toBe(8);
    expect(engine.itemStands.size).toBe(8);
    expect(engine.keyTile).not.toBeNull();
    expect(engine.hiddenWallTile).not.toBeNull();
    expect(engine.totalCoins).toBe(engine.coins.size);
    expect(engine.totalCoins).toBeGreaterThan(50);
    expect(new Set([...engine.coins]).size).toBe(engine.coins.size);
  });

  it("settles back before halfway without collecting the next tile", () => {
    const engine = makeEngine();
    engine.pressDirection("up");
    tickFor(engine, 0.1);
    engine.releaseDirection("up");
    expect(engine.player.tile).toEqual(ruleArena.start);
    expect(engine.player.moveDir).toBeNull();
    expect(engine.coins.size).toBe(engine.totalCoins);
    expect(engine.playerNoiseRadius).toBe(0);
  });

  it("finishes the step after halfway and collects exactly once", () => {
    const engine = makeEngine();
    engine.pressDirection("up");
    tickFor(engine, 0.3);
    engine.releaseDirection("up");
    tickFor(engine, 0.6);
    expect(engine.player.tile).toEqual({ x: 8, y: 12 });
    expect(engine.coins.size).toBe(engine.totalCoins - 1);
    expect(engine.player.moveDir).toBeNull();
    expect(engine.player.stepAcc).toBe(0);
    expect(engine.playerNoiseRadius).toBe(0);
  });

  it("reverses mid-edge without entering the far tile or walking through a wall", () => {
    const engine = makeEngine();
    engine.pressDirection("left");
    engine.tick(0.3);
    const before = engine.player.stepAcc;
    engine.pressDirection("right"); // a wall is immediately right of spawn
    expect(engine.player.moveDir).toBe("right");
    expect(engine.player.stepAcc).toBeCloseTo(-before);
    engine.tick(0.1);
    expect(Math.abs(engine.player.stepAcc)).toBeLessThan(before);
    engine.tick(0.6);
    expect(engine.player.tile).toEqual(ruleArena.start);
    expect(engine.player.moveDir).toBeNull();
    expect(engine.coins.size).toBe(engine.totalCoins);
  });

  it("carries fractional movement across centres for both player and guards", () => {
    const engine = makeEngine();
    const red = engine.guardians[0]!;
    engine.pressDirection("up");
    engine.tick(1);
    expect(engine.player.tile).toEqual({ x: 8, y: 11 });
    expect(engine.player.stepAcc).toBeCloseTo(0.25);
    expect(red.stepAcc).toBeCloseTo(0.62);
  });

  it("does not run into walls", () => {
    const engine = makeEngine();
    engine.player.tile = { x: 7, y: 13 };
    engine.pressDirection("down");
    tickFor(engine, 0.6);
    expect(engine.player.tile).toEqual({ x: 7, y: 13 });
    expect(engine.player.moveDir).toBeNull();
  });

  it("turns at the next tile centre with held input", () => {
    const engine = makeEngine();
    engine.pressDirection("up");
    tickFor(engine, 0.1);
    engine.pressDirection("left");

    let guard = 0;
    while (engine.player.moveDir !== "left" && guard < 120) {
      engine.tick(1 / 60);
      guard += 1;
    }
    expect(engine.player.moveDir).toBe("left");
    expect(engine.player.tile).toEqual({ x: 8, y: 12 });

    tickFor(engine, 0.3);
    engine.releaseDirection("left");
    tickFor(engine, 0.6);
    expect(engine.player.tile).toEqual({ x: 7, y: 12 });
    expect(engine.player.moveDir).toBeNull();
  });

  it("lets the player cross an unoccupied altar and collect on the far side", () => {
    const engine = makeEngine();
    engine.guardians[0]!.tile = { x: 8, y: 7 };
    engine.player.tile = { x: 2, y: 3 };
    engine.pressDirection("up");
    tickFor(engine, 0.5);
    expect(engine.player.tile).toEqual(ruleArena.altars[0]);
    expect(engine.coins.size).toBe(engine.totalCoins);
    tickFor(engine, 0.45);
    expect(engine.player.tile).toEqual({ x: 2, y: 1 });
    expect(engine.coins.size).toBe(engine.totalCoins - 1);
  });

  it("routes a pursuing guard through the same altar and around the solid wall", () => {
    const engine = makeEngine();
    engine.player.tile = { x: 3, y: 2 };
    const red = engine.guardians[0]!;
    red.tile = { x: 2, y: 3 };
    red.behavior = "hunt";
    expect(isFloor(engine.level.grid, { x: 3, y: 3 })).toBe(false);
    tickFor(engine, 0.7);
    expect(red.tile).toEqual(ruleArena.altars[0]);
    expect(red.moveDir).toBe("right");
  });
});

describe("guardian perception and speed", () => {
  it("uses stopped noise 0 and moving noise 2 by default", () => {
    const engine = makeEngine();
    expect(engine.playerNoiseRadius).toBe(0);
    engine.pressDirection("up");
    engine.tick(1 / 60);
    expect(engine.playerNoiseRadius).toBeCloseTo(2);
    engine.releaseDirection("up");
    tickFor(engine, 0.6);
    expect(engine.player.moveDir).toBeNull();
    expect(engine.playerNoiseRadius).toBe(0);
  });

  it("detects a patrolling guard only when footsteps overlap its sense radius", () => {
    const engine = makeEngine();
    const red = engine.guardians[0]!;
    const originalTile = { x: 8, y: 8 }; // 5 steps from start, 1 beyond base detect 4
    red.tile = { ...originalTile };
    red.behavior = "patrol";
    red.condition = "normal";
    red.moveDir = null;
    red.stepAcc = 0;

    engine.tick(1 / 60); // player stopped: 5 > 4
    expect(red.behavior).toBe("patrol");

    red.tile = { x: 8, y: 8 };
    red.behavior = "patrol";
    red.moveDir = null;
    red.stepAcc = 0;
    engine.pressDirection("up");
    engine.tick(1 / 60); // moving noise 2 -> 5 <= 4 + 2
    expect(red.behavior).toBe("alert");
  });

  it("reduces footstep range with Light Foot (active buff)", () => {
    const engine = makeEngine({
      initialItems: [{ type: "lightFoot", grade: 4, count: 1 }],
    });
    expect(engine.useItem(0, () => true)).toBe(true);
    engine.pressDirection("up");
    engine.tick(1 / 60);
    expect(engine.player.moveDir).toBe("up");
    expect(engine.playerNoiseRadius).toBe(0);
    expect(engine.player.lightFootReduction).toBe(1);
  });

  it.each([
    [undefined, 2, 6],
    [0, 1, 5],
    [1, 0.7, 4],
    [2, 0.4, 4],
    [3, 0.2, 4],
    [4, 0, 4],
  ] as const)("applies grade %s to actual patrol alerts", (grade, radius, limit) => {
    for (const distance of [limit, limit + 1]) {
      const engine = makeEngine({
        initialItems: grade === undefined ? [] : [{ type: "lightFoot", grade, count: 1 }],
      });
      if (grade !== undefined) engine.useItem(0, () => true);
      const red = engine.guardians[0];
      red.tile = { x: 8, y: 13 - distance };
      engine.pressDirection("up");
      engine.tick(1 / 60);
      expect(engine.playerNoiseRadius).toBeCloseTo(radius);
      expect(red.behavior).toBe(distance <= limit ? "alert" : "patrol");
    }
  });

  it("restores normal footsteps when Light Foot expires", () => {
    const engine = makeEngine({ initialItems: [{ type: "lightFoot", grade: 0, count: 1 }] });
    engine.useItem(0, () => true);
    tickFor(engine, 4.9);
    engine.pressDirection("up");
    engine.tick(1 / 60);
    expect(engine.playerNoiseRadius).toBe(1);
    engine.tick(0.2);
    expect(engine.playerNoiseRadius).toBe(2);
  });

  it("alerts for 0.4s, then hunts while the target is within chase range", () => {
    const engine = makeEngine();
    const red = engine.guardians[0]!;
    red.tile = { x: 8, y: 10 };
    red.behavior = "patrol";
    red.condition = "normal";
    red.moveDir = null;
    red.stepAcc = 0;

    engine.tick(1 / 60);
    expect(red.behavior).toBe("alert");
    tickFor(engine, 0.45);
    expect(red.behavior).toBe("hunt");
  });

  it("drops a hunt when the target is beyond chase distance", () => {
    const engine = makeEngine();
    const red = engine.guardians[0]!;
    red.tile = { x: 8, y: 1 }; // BFS distance 12 from (8,13), chase range 9
    red.behavior = "hunt";
    red.condition = "normal";
    red.moveDir = null;
    red.stepAcc = 0;
    engine.tick(1 / 60);
    expect(red.behavior).toBe("patrol");
  });

  it("applies difficulty speed multipliers and red rage near the end", () => {
    const normal = makeEngine();
    const red = normal.guardians[0]!;
    const baseSpeed = 2.25 * 0.72;
    expect(normal["getGuardSpeed"](red)).toBeCloseTo(baseSpeed);

    normal.coins.clear(); // <20% of total coins
    expect(normal["getGuardSpeed"](red)).toBeCloseTo(baseSpeed * 1.06);

    const hard = makeEngine({ difficulty: "hard", seed: 2002 });
    expect(hard["getGuardSpeed"](hard.guardians[0]!)).toBeCloseTo(baseSpeed * 1.1);
  });
});

describe("item use, targeting and hammer", () => {
  it("does not consume a control item when no visible target exists", () => {
    const engine = makeEngine({
      initialItems: [{ type: "phase", grade: 0, count: 1 }],
    });
    expect(engine.useItem(0, () => false)).toBe(false);
    expect(engine.inventory).toHaveLength(1);
    expect(engine.inventory[0]?.count).toBe(1);
    expect(engine.guardians.every((guardian) => guardian.condition === "normal")).toBe(true);
  });

  it("locks the nearest visible guard and applies control duration with difficulty resistance", () => {
    const engine = makeEngine({
      initialItems: [{ type: "petrify", grade: 0, count: 1 }],
    });
    expect(engine.useItem(0, () => true)).toBe(true);
    expect(engine.inventory).toHaveLength(0);
    const petrified = engine.guardians.filter((guardian) => guardian.condition === "petrify");
    expect(petrified).toHaveLength(1);
    expect(petrified[0]?.conditionEndsAt).toBeCloseTo(4.0);

    const hard = makeEngine({
      difficulty: "hard",
      seed: 2002,
      initialItems: [{ type: "petrify", grade: 0, count: 1 }],
    });
    hard.useItem(0, () => true);
    const hardPetrified = hard.guardians.find((guardian) => guardian.condition === "petrify");
    expect(hardPetrified?.conditionEndsAt).toBeCloseTo(4.0 * (1 - 0.2));
  });

  it("prefers hunting/frenzy guards over nearer idle guards for auto-lock", () => {
    const engine = makeEngine({
      initialItems: [{ type: "phase", grade: 0, count: 1 }],
    });
    // make the far red guard the hunter and the nearest visible guard irrelevant
    const red = engine.guardians[0]!;
    const blue = engine.guardians[2]!;
    red.tile = { x: 2, y: 12 };
    red.behavior = "hunt";
    blue.tile = { x: 4, y: 13 };
    blue.behavior = "patrol";
    engine.useItem(0, () => true);
    expect(red.condition).toBe("phase");
    expect(blue.condition).toBe("normal");
  });

  it("applies buffs, refreshes non-stacking, and uses grade-scaled values", () => {
    const engine = makeEngine({
      initialItems: [
        { type: "speed", grade: 2, count: 1 },
        { type: "lightFoot", grade: 4, count: 1 },
        { type: "smoke", grade: 0, count: 1 },
      ],
    });
    expect(engine.useItem(0, () => true)).toBe(true);
    expect(engine.player.speedBuffBonus).toBeCloseTo(0.2);
    expect(engine.player.speedBuffUntil).toBeCloseTo(6.5);

    expect(engine.useItem(0, () => true)).toBe(true); // old slot 0 shifted to lightFoot
    expect(engine.player.lightFootReduction).toBe(1);
    expect(engine.player.lightFootUntil).toBeCloseTo(12);

    expect(engine.useItem(0, () => true)).toBe(true); // smoke
    expect(engine.smokes).toHaveLength(1);
    expect(engine.smokes[0]?.endsAt).toBeCloseTo(3);
  });

  it("doubles newly applied control/smoke durations during final frenzy (not buffs)", () => {
    const engine = makeEngine({
      initialItems: [
        { type: "phase", grade: 1, count: 1 },
        { type: "speed", grade: 0, count: 1 },
        { type: "smoke", grade: 0, count: 1 },
      ],
    });
    engine.finalFrenzy = true;
    engine.useItem(0, () => true);
    const phased = engine.guardians.find((guardian) => guardian.condition === "phase");
    expect(phased?.conditionEndsAt).toBeCloseTo(4.0 * 2);
    engine.useItem(0, () => true); // speed
    expect(engine.player.speedBuffUntil).toBeCloseTo(4); // no doubling
    engine.useItem(0, () => true); // smoke
    expect(engine.smokes[0]?.endsAt).toBeCloseTo(3 * 2);
  });

  it("blocks in-flight entry into new smoke but lets a guard leave it", () => {
    const engine = makeEngine({ initialItems: [{ type: "smoke", grade: 0, count: 1 }] });
    const [incoming, leaving] = engine.guardians;
    Object.assign(incoming, { tile: { x: 8, y: 12 }, moveDir: "down", stepAcc: 0.99, behavior: "hunt" });
    Object.assign(leaving, { tile: { ...engine.player.tile }, moveDir: "left", stepAcc: 0.99, behavior: "hunt" });
    engine.player.invulnerableUntil = 1 / 30;
    expect(engine.useItem(0, () => true)).toBe(true);
    engine.tick(1 / 60);
    expect(incoming.tile).toEqual({ x: 8, y: 12 });
    expect(leaving.tile).toEqual({ x: 7, y: 13 });
    engine.tick(1);
    expect(engine.player.dolls).toBe(2);
  });

  it("places a trap on the player's tile and roots a guard that steps on it", () => {
    const engine = makeEngine({
      initialItems: [{ type: "trap", grade: 0, count: 1 }],
    });
    expect(engine.useItem(0, () => true)).toBe(true);
    expect(engine.traps).toHaveLength(1);
    expect(engine.traps[0]?.tile).toEqual({ x: 8, y: 13 });

    const red = engine.guardians[0]!;
    red.tile = { x: 8, y: 12 };
    red.behavior = "hunt";
    red.condition = "normal";
    red.moveDir = null;
    red.stepAcc = 0;
    red.lastDir = null;

    tickFor(engine, 0.8);
    expect(red.condition).toBe("trap");
    expect(engine.traps).toHaveLength(0);
    expect(engine.usedDoll).toBe(true);
    expect(engine.player.invulnerableUntil).toBeGreaterThan(0);
  });

  it("shatters petrified or chaotic guards in same/adjacent tiles and resets cooldown", () => {
    const engine = makeEngine();
    const red = engine.guardians[0]!;
    red.tile = { x: 8, y: 12 };
    red.condition = "petrify";
    red.conditionEndsAt = 10;

    expect(engine.useHammer()).toBe(true);
    expect(red.condition).toBe("respawn");
    expect(engine.shatterScore).toBe(200);
    expect(engine.killBeforeFrenzy).toBe(true);
    expect(engine.useHammer()).toBe(false); // cooldown / action lock

    engine.toolCooldownUntil = 0;
    engine.player.actionLockUntil = 0;
    const blue = engine.guardians[2]!;
    blue.tile = { x: 8, y: 13 };
    blue.condition = "chaos";
    blue.conditionEndsAt = 10;
    expect(engine.useHammer()).toBe(true);
    expect(engine.shatterScore).toBe(200 + 400);
  });

  it("bumps the hidden wall with a key to obtain the relic and chaos-stun every active guard", () => {
    const engine = makeEngine();
    const wall = engine.hiddenWallTile;
    expect(wall).not.toBeNull();
    if (!wall) return;

    let approach: { point: { x: number; y: number }; direction: (typeof ALL_DIRECTIONS)[number] } | null = null;
    for (const direction of ALL_DIRECTIONS) {
      const point = neighbor(wall, OPPOSITE_DIRECTION[direction]);
      if (isFloor(engine.level.grid, point)) {
        approach = { point, direction };
        break;
      }
    }
    expect(approach).not.toBeNull();
    if (!approach) return;

    engine.player.tile = { ...approach.point };
    engine.player.moveDir = null;
    engine.player.stepAcc = 0;
    engine.keyHeld = true;
    engine.pressDirection(approach.direction);
    engine.tick(1 / 60);

    expect(engine.relicAcquiredThisRun).toBe(true);
    expect(engine.keyConsumed).toBe(true);
    expect(engine.keyHeld).toBe(false);
    expect(engine.hiddenWallTile).toBeNull();
    expect(engine.relicScore).toBe(1000);
    expect(engine.guardians.every((guardian) => guardian.condition === "chaos")).toBe(true);
    expect(engine.guardians[0]?.conditionEndsAt).toBeCloseTo(6.0 + 1 / 60);
    expect(pointsEqual(engine.player.tile, approach.point)).toBe(true);
    expect(pointKey(approach.point)).not.toBe("");
  });
});
