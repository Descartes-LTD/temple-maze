import { describe, it, expect } from "vitest";
import { campaignLevel, temples } from "../src/data/levels/campaign";
import { GameEngine } from "../src/core/engine";
import { Driver } from "../scripts/whitebox/pilot";
import routes from "./fixtures/whitebox-routes.json";
import { Signals, type Cue } from "../src/render/procedural/signals";
import { sounds } from "../src/render/procedural/audio";

describe("Campaign feedback", () => {
  it.each(temples)("%s plays the same clear without double firing effects on repeated draws", (id) => {
    const r = routes.runs.find((run) => run.id === id && run.difficulty === "normal")!;
    const game = new GameEngine(campaignLevel(id, "normal", r.seed), {
      difficulty: "normal",
      seed: r.seed,
    });
    const signals = new Signals();
    const events: Cue[] = [];
    const poll = () => {
      for (const e of signals.poll(game)) {
        events.push(e.cue);
        if (e.cue === "alert") expect(e.guard).toBeTruthy();
        expect(sounds[e.cue].length).toBeGreaterThan(0);
      }
    };
    const driver = new Driver(game, poll);
    poll();
    for (const key of r.inputs) {
      if (!driver.input(key)) throw Error("Bad input: " + key);
      poll();
      expect(signals.poll(game)).toEqual([]);
    }
    expect(events.filter((e) => e === "coin")).toHaveLength(game.totalCoins);
    expect(events.filter((e) => e === "gem")).toHaveLength(8);
    expect(events).toEqual(
      expect.arrayContaining(["alert", "supply", "key", "relic", "break", "revive", "escape", "cleared"]),
    );
    expect(events.filter((e) => e === "escape")).toHaveLength(1);
    expect(game.result?.score).toBe(r.score);
    expect(new Signals().poll(game)).toEqual([]);
    expect(signals.poll(new GameEngine(game.level, { difficulty: "normal", seed: 7 }))).toEqual([]);
  });
  it("distinguishes the decoy from the final catch", () => {
    const game = new GameEngine(campaignLevel("qin", "normal", 4), { difficulty: "normal", seed: 4 });
    const signals = new Signals();
    const events: Cue[] = [];
    for (let i = 0; i < 3; i++) {
      const guard = game.guardians[0];
      guard.tile = { ...game.player.tile };
      game.player.invulnerableUntil = 0;
      signals.poll(game);
      game.tick(1 / 60);
      events.push(...signals.poll(game).map((e) => e.cue));
    }
    expect(events.filter((c) => c === "doll" || c === "failed")).toEqual(["doll", "doll", "failed"]);
  });
});
