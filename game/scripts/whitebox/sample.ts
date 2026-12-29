import { campaignLevel, temples, modes } from "../../src/data/levels/campaign";
import { play } from "./pilot";
import { DOLL_COUNT, ITEM_TYPES } from "../../src/core/config";
import type { ItemStack } from "../../src/core/types";

import { CHALLENGE_RULES_VERSION } from "../../src/core/progress";
import { generateLevel } from "../../src/core/levelGenerator";
import { layoutSpec } from "../../src/data/levels/balance";

// Paired trials use the same world and decision seed in every loadout.
export const profiles = ["empty", "equipped", "revisit"] as const;
export function sample(count: number, modeIndex: number, old = false, start = 1, single = false) {
  const difficulty = modes[modeIndex];
  const results = [];
  for (const [i, id] of temples.entries()) {
    for (let seed = start; seed < start + count; seed++) {
      const level = old
        ? generateLevel({
            ...layoutSpec(id, difficulty, seed),
            baseParams: {
              detectRange: 4 + i,
              chaseRange: 9 + 2 * i,
              guardianSpeed: (72 + i * 6) / 100,
              parTimeSeconds: modeIndex === 2 ? 420 : 135 + i * 45,
            },
          })
        : campaignLevel(id, difficulty, seed);
      for (const profile of single ? ITEM_TYPES : profiles) {
        const initialItems = loadout(profile, seed);
        const driver = play(level, {
          difficulty,
          seed,
          initialItems,
          relicAlreadyObtained: profile === "revisit",
        });
        const g = driver.game;
        results.push({
          difficulty,
          id,
          seed,
          profile,
          status: g.status,
          stars: g.result?.stars ?? 0,
          gold: g.result?.border === "gold",
          time: +g.elapsedSeconds.toFixed(2),
          catches: DOLL_COUNT - g.player.dolls + Number(g.status === "failed"),
          remaining: g.remainingCollectibles,
          frenzy: !!driver.frenzyAt,
          casts: driver.casts,
        });
      }
    }
  }
  return results;
}

function loadout(profile: (typeof profiles)[number] | ItemStack["type"], seed: number): ItemStack[] {
  if (profile === "revisit" || profile === "empty") return [];
  if (profile === "equipped")
    return [0, 3].map((offset) => ({
      type: ITEM_TYPES[((seed - 1) % 3) + offset],
      grade: 1,
      count: 2,
    }));
  return [{ type: profile, grade: 1, count: 2 }];
}

export function routes() {
  const runs = [];
  for (const difficulty of modes)
    for (const id of temples) {
      let won = false;
      for (let seed = 1; seed <= 100; seed++) {
        const gameLevel = campaignLevel(id, difficulty, seed);
        const driver = play(gameLevel, { difficulty, seed });
        const { game: g, inputs, frenzyAt } = driver;
        if (g.result?.stars !== 3 || !g.result.relicAcquiredThisRun) continue;
        runs.push({
          difficulty,
          id,
          seed,
          inputs,
          frenzyAt,
          steps: g.logicStep,
          gate: g.exitGate,
          score: g.result.score,
        });
        won = true;
        break;
      }
      if (!won) throw Error("Missing route: " + difficulty + " " + id);
    }
  return { rules: CHALLENGE_RULES_VERSION, runs };
}
