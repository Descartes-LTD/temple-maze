import { describe, expect, it } from "vitest";
import { GameEngine } from "../src/core/engine";
import { pointKey } from "../src/core/grid";
import { debugArena } from "../src/data/levels/debugArena";
import { createReplay, REPLAY_SEED, type ReplayEnding } from "../src/debug2d/replay";

function play(ending: ReplayEnding, fps: number) {
  const game = new GameEngine(debugArena, { difficulty: "normal", seed: REPLAY_SEED });
  const input = createReplay(game, ending);
  const trace: string[] = [];
  const catches: number[] = [];
  let previous = "";
  let dolls = game.player.dolls;
  const beforeStep = (step: number) => {
    if (game.player.dolls < dolls) catches.push(step);
    dolls = game.player.dolls;
    const state = [
      pointKey(game.player.tile), game.coins.size, game.gems.size, game.itemStands.size,
      game.keyHeld, game.relicAcquiredThisRun, game.shatterScore, game.finalFrenzy,
    ].join("/");
    if (state !== previous) trace.push(`${step}:${state}`);
    previous = state;
    input(step);
  };
  for (let frame = 0; frame < fps * 320 && game.status === "playing"; frame++) {
    game.tick(1 / fps, beforeStep);
  }
  return { trace, catches, result: game.result, exit: game.exitGate, tile: game.player.tile };
}

describe("full debug arena runs with recorded input only", () => {
  for (const ending of ["cleared", "failed"] as const) {
    it(`matches the complete ${ending} route at 30, 60 and 120 fps`, () => {
      const reference = play(ending, 60);
      expect(reference.catches).toEqual([12884]);
      expect(reference.exit).toEqual({ x: 30, y: 13 });
      expect(reference.result).toMatchObject({
        status: ending, score: 5490, coinScore: 3240, gemScore: 1050,
        keyFoundThisRun: true, keyConsumed: true, relicAcquiredThisRun: true,
        killBeforeFrenzy: true, shatterScore: 200,
        stars: ending === "cleared" ? 2 : 0,
        border: ending === "cleared" ? "gold" : "none",
        elapsedSeconds: (ending === "cleared" ? 16653 : 15787) / 60,
      });
      if (ending === "cleared") expect(reference.tile).toEqual(reference.exit);
      for (const fps of [30, 120]) expect(play(ending, fps)).toEqual(reference);
    });
  }
});
