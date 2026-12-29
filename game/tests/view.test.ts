import { describe, expect, it } from "vitest";
import { GameEngine } from "../src/core/engine";
import { TempleView, VIEW, clearSight, playerPosition, position } from "../src/render/view";
import { BASE_PLAYER_SPEED_TILES, LOGIC_HZ } from "../src/core/config";
import { campaignLevel } from "../src/data/levels/campaign";
import { ruleArena } from "./fixtures/ruleArena";
import { createReplay, REPLAY_SEED } from "../src/debug2d/replay";
import { debugArena } from "../src/data/levels/debugArena";

describe("Player movement between fixed ticks", () => {
  it.each([30, 60, 75, 90, 120, 144, "variable"] as const)(
    "tracks continuous movement without camera jitter at %s Hz",
    (hz) => {
      const game = new GameEngine(campaignLevel("qin", "normal", 1), { difficulty: "normal", seed: 42 });
      const view = new TempleView();
      view.resize(16 / 9);
      let prev = playerPosition(game);
      view.follow(prev, 0, true);
      game.pressDirection("right");
      const frameTimes = [16, 17, 16, 34, 9, 8, 16, 20, 14];
      const screen: number[] = [];
      let time = 0;
      for (let i = 0; time < 2.5; i++) {
        const dt = hz === "variable" ? frameTimes[i % frameTimes.length] / 1000 : 1 / hz;
        time += dt;
        game.tick(dt);
        const hero = playerPosition(game);
        view.follow(hero, dt, false, prev);
        if (time > 1.1) {
          expect(hero.x - prev.x).toBeCloseTo(dt * BASE_PLAYER_SPEED_TILES, 9);
          screen.push(view.project(hero, 0).x * 640);
        }
        prev = hero;
      }
      expect(Math.max(...screen) - Math.min(...screen)).toBeLessThan(0.1);
    },
  );

  it("follows both legs of a turn without cutting the corner", () => {
    const g = new GameEngine(ruleArena, { difficulty: "normal", seed: 8 });
    g.pressDirection("up");
    g.tick(53 / LOGIC_HZ);
    g.pressDirection("right");
    g.tick(1.25 / LOGIC_HZ);
    expect(playerPosition(g).x).toBe(8);
    expect(playerPosition(g).y).toBeGreaterThan(11);
    g.tick(0.25 / LOGIC_HZ);
    expect(playerPosition(g).x).toBeGreaterThan(8);
    expect(playerPosition(g).y).toBe(11);
  });

  it("keeps reversals continuous and never interpolates across a doll teleport", () => {
    const g = new GameEngine(ruleArena, { difficulty: "normal", seed: 8 });
    g.pressDirection("up");
    g.tick(10.5 / LOGIC_HZ);
    const before = playerPosition(g);
    g.pressDirection("down");
    expect(playerPosition(g)).toEqual(before);
    g.tick(1.25 / LOGIC_HZ);
    expect(playerPosition(g).y).toBeGreaterThan(before.y);
    g.releaseDirection("down");
    expect(playerPosition(g)).toEqual(g.player.tile);
    g.guardians[0].tile = g.player.tile;
    g.pressDirection("up");
    g.tick(1 / LOGIC_HZ);
    expect(g.usedDoll).toBe(true);
    expect(playerPosition(g)).toEqual(position(g.player));
  });
});

describe("P1 lock and camera", () => {
  it("blocks corner peeking symmetrically and allows an open diagonal", () => {
    const a = { x: 0, y: 0 },
      b = { x: 2, y: 2 };
    for (const grid of [
      [".#.", "...", "..."],
      ["...", ".#.", "..."],
      ["...", "...", ".#."],
    ]) {
      expect(clearSight(grid, a, b)).toBe(false);
      expect(clearSight(grid, b, a)).toBe(false);
    }
    expect(clearSight(["...", "...", "..."], a, b)).toBe(true);
  });

  it.each([4 / 3, 16 / 9, 21 / 9])(
    "keeps north up, excludes walls and screen edges at aspect %f",
    (aspect) => {
      const game = new GameEngine(ruleArena, {
        difficulty: "normal",
        seed: 8,
        initialItems: [{ type: "phase", grade: 0, count: 1 }],
      });
      const view = new TempleView();
      view.resize(aspect);
      view.follow(game.player.tile, 0, true);
      const visible = (_: unknown, g: (typeof game.guardians)[number]) => view.visible(game, g);
      const [red, pink, blue, orange] = game.guardians;
      red.tile = { x: 8, y: 5 }; // clear corridor, beyond top of viewport
      pink.tile = { x: 6, y: 11 }; // on screen, wall on ray
      blue.tile = orange.tile = red.tile;
      expect(clearSight(ruleArena.grid, game.player.tile, red.tile)).toBe(true);
      expect(view.project(red.tile).y).toBeGreaterThan(1);
      expect(Math.abs(view.project(pink.tile).x)).toBeLessThan(1);
      expect(game.lockTarget(visible)).toBeNull();
      expect(game.useItem(0, visible)).toBe(false);
      expect(game.inventory).toHaveLength(1);
      red.tile = { x: 8, y: 10 };
      red.behavior = "hunt";
      blue.tile = { x: 8, y: 12 };
      expect(view.project(red.tile).y).toBeGreaterThan(view.project(blue.tile).y);
      expect(game.lockTarget(visible)).toBe(red);
      expect(game.useItem(0, visible)).toBe(true);
      expect(red.condition).toBe("phase");
      expect(game.inventory).toHaveLength(0);
    },
  );

  it("clears the arena using camera visibility and the recorded controls", () => {
    const game = new GameEngine(debugArena, { difficulty: "normal", seed: REPLAY_SEED });
    const view = new TempleView();
    view.resize(VIEW.challengeAspect);
    view.follow(game.player.tile, 0, true);
    const replay = createReplay(game, "cleared", (_, g) => view.visible(game, g));
    game.tick(320, (step) => {
      view.follow(position(game.player), 1 / 60);
      replay(step);
    });
    expect(game.result).toMatchObject({
      status: "cleared",
      score: 5490,
      stars: 2,
      border: "gold",
      elapsedSeconds: 277.55,
    });
  });
});
