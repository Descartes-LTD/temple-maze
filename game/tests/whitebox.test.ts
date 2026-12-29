import { describe, expect, it } from "vitest";
import { Driver } from "../scripts/whitebox/pilot";
import { GameEngine } from "../src/core/engine";
import { isFloor, manhattan, neighbor, ALL_DIRECTIONS } from "../src/core/grid";
import { CHALLENGE_RULES_VERSION } from "../src/core/progress";
import { validateLevel } from "../src/core/level";
import { campaignLevel, modes, temples, mapSize } from "../src/data/levels/campaign";
import { getGradeWeightsFor, getMaxGradeFor, DIFFICULTY_CONFIG } from "../src/core/config";
import recording from "./fixtures/whitebox-routes.json";

describe("campaign whiteboxes", () => {
  it("pins one current input recording per temple and mode", () => {
    expect(recording.rules).toBe(CHALLENGE_RULES_VERSION);
    expect(recording.runs).toHaveLength(temples.length * modes.length);
  });
  for (const [i, id] of temples.entries()) {
    it(id + " shares immutable source data between Normal and Hard", () => {
      const level = campaignLevel(id, "normal", 0);
      const hard = campaignLevel(id, "hard", 123);
      expect(level).toEqual(hard);
      level.grid[1] = "";
      level.altars[0].x = -1;
      expect(campaignLevel(id, "normal", 999)).toEqual(hard);
      const first = campaignLevel(id, "challenge", 0);
      expect(campaignLevel(id, "challenge", 0)).toEqual(first);
      expect(campaignLevel(id, "challenge", 1).grid).not.toEqual(first.grid);
    });
    for (const difficulty of modes) {
      const challenge = difficulty === "challenge";
      const label = difficulty + " " + id;
      it(label + " validates placement, supplies and difficulty limits", () => {
        const level = campaignLevel(id, difficulty, 42);
        expect(validateLevel(level)).toEqual({ ok: true, errors: [] });
        expect(level.grid).toHaveLength(mapSize(id, difficulty));
        expect(level.altars).toHaveLength(4);
        expect(level.treasureSpots).toHaveLength(challenge ? 6 : [4, 4, 5, 5, 6][i]);
        expect(level.gemSpawns).toHaveLength(8);
        expect(level.exitGates).toHaveLength(4);
        expect(level.hiddenWallCandidates).toHaveLength(6);
        for (const p of level.hiddenWallCandidates) {
          expect(ALL_DIRECTIONS.some((d) => isFloor(level.grid, neighbor(p, d)))).toBe(true);
        }
        const cfg = DIFFICULTY_CONFIG[difficulty];
        expect([cfg.itemSlots, cfg.controlResistance, cfg.respawnSeconds]).toEqual(
          { normal: [5, 0, 6], hard: [3, 0.2, 4.5], challenge: [2, 0.35, 3.5] }[difficulty],
        );
        const weights = getGradeWeightsFor(difficulty, i + 1);
        expect(weights.reduce((a, b) => a + b, 0)).toBe(100);
        const cap = getMaxGradeFor(difficulty, i + 1);
        expect(weights[cap]).toBeGreaterThan(0);
        const histogram = [0, 0, 0, 0, 0];
        for (let seed = 0; seed < 256; seed++) {
          const g = new GameEngine(level, { difficulty, seed });
          if (g.chaseRange <= g.detectRange + 2) throw Error("Chase margin");
          for (const stand of g.itemStands.values()) {
            if (stand.grade > cap) throw Error("Grade cap");
            if (!stand.reward) histogram[stand.grade]++;
          }
        }
        const total = histogram.reduce((a, b) => a + b, 0);
        weights.forEach((weight, index) => {
          if (!weight) expect(histogram[index]).toBe(0);
          else expect(Math.abs(histogram[index] / total - weight / 100)).toBeLessThan(0.065);
        });
      });
      it(label + " clears with three stars and a first relic on an empty pack", () => {
        const route = recording.runs.find((r) => r.difficulty === difficulty && r.id === id)!;
        const seed = route.seed;
        const level = campaignLevel(id, difficulty, seed);
        const game = new GameEngine(level, { difficulty, seed });
        const actors = [game.player, ...game.guardians];
        const previous = actors.map((a) => ({ ...a.tile }));
        const check = () => {
          for (const [i, actor] of actors.entries()) {
            const p = actor.tile;
            if (!isFloor(level.grid, p)) throw Error("Out of bounds or inside wall");
            // Guardians can teleport back to their altar on respawn.
            if (manhattan(p, previous[i]) > 1 && !(i && level.altars.some((a) => !manhattan(p, a))))
              throw Error("Skipped tile");
            previous[i] = p;
          }
        };
        const driver = new Driver(game, check);
        for (const key of route.inputs)
          if (!driver.input(key)) throw Error("Invalid input at " + game.logicStep);
        check();
        expect(game.logicStep).toBe(route.steps);
        expect(driver.frenzyAt).toBe(route.frenzyAt);
        expect(driver.frenzyAt).toBeGreaterThan(0);
        expect(game.logicStep).toBeGreaterThan(driver.frenzyAt);
        expect(game.remainingCollectibles).toBe(0);
        expect(game.player.tile).toEqual(route.gate);
        expect(game.exitGate).toEqual(route.gate);
        expect(game.result).toMatchObject({
          status: "cleared",
          stars: 3,
          border: "gold",
          killBeforeFrenzy: true,
          usedDoll: false,
          carriedKeyAtStart: false,
          keyConsumed: true,
          keyFoundThisRun: true,
          relicAcquiredThisRun: true,
          noDamageBonus: challenge ? 1000 : 0,
          score: route.score,
        });
        const bonus = challenge ? Math.max(0, level.baseParams.parTimeSeconds - game.elapsedSeconds) * 10 : 0;
        expect(game.result!.timeBonus).toBeCloseTo(bonus);
        expect(game.result!.score).toBeCloseTo(game.currentScore + bonus + (challenge ? 1000 : 0));
      });
    }
  }
});
