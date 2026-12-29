import { describe, expect, it } from "vitest";
import { Campaign } from "../src/core/campaign";
import { GameEngine } from "../src/core/engine";
import { validateLevel } from "../src/core/level";
import { SaveStore } from "../src/core/save";
import { TrainingSession } from "../src/core/training";
import type { Direction } from "../src/core/types";
import { trials } from "../src/data/levels/training";
import { TempleView } from "../src/render/view";

function move(s: TrainingSession, dir: Direction, tiles: number) {
  const g = s.game;
  g.pressDirection(dir);
  const result = s.advance(tiles * 0.45);
  g.releaseDirection(dir);
  return result;
}
function cast(s: TrainingSession) {
  const g = s.game;
  const view = new TempleView();
  view.resize(390 / 844, true);
  view.follow(g.player.tile, 0, true);
  expect(g.useItem(0, (_, guard) => view.visible(g, guard))).toBe(true);
  s.advance(1 / 60);
}

describe("Trial Court", () => {
  it.each(trials)("loads %s independently with validated, isolated supplies", (id) => {
    const s = new TrainingSession(id);
    expect(validateLevel(s.game.level).errors).toEqual([]);
    expect(s.game.training).toBe(true);
    expect(() => new GameEngine(s.game.level, { difficulty: "normal", seed: 0 })).toThrow("training mode");
    const g = s.game;
    s.next();
    expect(s.game).toBe(g);
    s.reset();
    expect(s.game).not.toBe(g);
    expect(s.game.inventory).toEqual(g.inventory);
  });

  it("collects on the loop and opens the gate only after the last gem", () => {
    const s = new TrainingSession("walk");
    move(s, "up", 4);
    move(s, "right", 4);
    expect(s.game.exitOpen).toBe(false);
    move(s, "down", 4);
    expect(s.game.remainingCollectibles).toBe(0);
    expect(s.game.exitOpen).toBe(true);
    expect(s.state).toBe("playing");
    move(s, "down", 2);
    expect(s.state).toBe("complete");
  });

  it("resets on detection even if a long frame reaches the gate, then allows a quiet crossing", () => {
    const s = new TrainingSession("quiet");
    expect(move(s, "up", 8)).toBe("spotted");
    expect(s.game.inventory[0].type).toBe("lightFoot");
    cast(s);
    move(s, "up", 8);
    expect(s.state).toBe("complete");
  });

  it("requires the real teleport, then a gate crossing", () => {
    const s = new TrainingSession("doll");
    expect(s.game.exitOpen).toBe(false);
    s.advance(3.5);
    expect(s.game.player.dolls).toBe(1);
    expect(s.game.player.invulnerableUntil).toBeGreaterThan(s.game.elapsedSeconds);
    expect(s.game.exitOpen).toBe(true);
    move(s, "left", 2);
    move(s, "up", 2);
    expect(s.state).toBe("complete");
  });

  it("requires a visible target, a triggered snare, an actual smoke diversion and a self-buff", () => {
    const s = new TrainingSession("tools");
    expect(s.game.useItem(0, () => false)).toBe(false);
    expect(s.game.inventory).toHaveLength(1);
    cast(s);
    expect(s.game.guardians.map((h) => h.condition)).toEqual(["normal", "phase"]);
    expect(s.state).toBe("checkpoint");
    s.next();
    cast(s);
    expect(s.advance(6)).toBe("caught");
    expect(s.stage).toBe(1);
    cast(s);
    expect(s.state).toBe("playing");
    move(s, "down", 1);
    s.advance(5.5);
    expect(s.game.guardians[0].condition).toBe("trap");
    s.next();
    expect(s.advance(7)).toBe("caught");
    expect(s.stage).toBe(2);
    cast(s);
    expect(s.state).toBe("playing");
    s.advance(4.2);
    expect(s.state).toBe("checkpoint");
    s.next();
    cast(s);
    expect(s.state).toBe("complete");
  });

  it("resupplies expired petrification and checks for respawn after the strike", () => {
    const s = new TrainingSession("hammer");
    cast(s);
    expect(s.game.useHammer()).toBe(false);
    expect(s.advance(4.1)).toBe("expired");
    cast(s);
    move(s, "up", 1);
    expect(s.game.useHammer()).toBe(true);
    s.advance(5);
    expect(s.state).toBe("playing");
    s.advance(1.1);
    expect(s.state).toBe("complete");
  });

  it("fills a stack, spends three to craft and equips the result", () => {
    const s = new TrainingSession("craft");
    for (let i = 0; i < 6; i++) s.practice();
    expect(s.locker).toEqual([{ type: "speed", grade: 0, count: 6 }]);
    s.practice();
    expect(s.locker.map((i) => i.count)).toEqual([3, 1]);
    s.practice();
    expect(s.state).toBe("complete");
    expect(s.pack).toEqual([{ type: "speed", grade: 1, count: 1 }]);
    expect(s.locker).toEqual([{ type: "speed", grade: 0, count: 3 }]);
    s.reset();
    expect([...s.locker, ...s.pack]).toEqual([]);
  });

  it("needs the key, relic and shatter, with recovery if chaos expires", () => {
    const s = new TrainingSession("relic");
    move(s, "up", 1);
    expect(s.game.keyHeld).toBe(true);
    move(s, "up", 1);
    expect(s.game.relicAcquiredThisRun).toBe(true);
    expect(s.advance(6.1)).toBe("expired");
    move(s, "up", 2);
    move(s, "left", 1);
    expect(s.game.useHammer()).toBe(true);
    s.advance(0.1);
    expect(s.state).toBe("complete");
  });

  it("gets caught during the gem sprint and restarts only the second checkpoint", () => {
    const s = new TrainingSession("escape");
    move(s, "up", 6);
    expect(s.state).toBe("checkpoint");
    s.next();
    move(s, "up", 2);
    expect(s.game.finalFrenzy).toBe(true);
    expect(s.advance(20)).toBe("caught");
    expect(s.stage).toBe(1);
    expect(s.game.remainingGems).toBe(1);
    move(s, "up", 2);
    move(s, "right", 4);
    expect(s.state).toBe("complete");
  });

  it("persists only checkmarks and preserves an equipped expedition across a reset", () => {
    let raw: string | null = null;
    const load = () =>
      new Campaign(
        new SaveStore({
          getItem: () => raw,
          setItem: (_, data) => {
            raw = data;
          },
        }),
      );
    const c = load();
    c.data.pack = [{ type: "phase", grade: 1, count: 2 }];
    c.data.locker = [{ type: "speed", grade: 0, count: 5 }];
    c.data.progress.challengeScores["0.7:qin:7"] = 9000;
    const original = structuredClone(c.data);
    trials.forEach((_, i) => c.recordTraining(i));
    const after = load();
    expect(after.data.progress.trainingCompleted).toEqual(trials.map(() => true));
    after.resetTraining();
    expect(load().data).toEqual(original);
  });
});
