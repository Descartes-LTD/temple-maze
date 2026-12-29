import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { runnerImport } from "vite";

const {
  module: { Driver },
} = await runnerImport("./scripts/whitebox/pilot.ts");
const {
  module: { GameEngine },
} = await runnerImport("./src/core/engine.ts");
const {
  module: { campaignLevel },
} = await runnerImport("./src/data/levels/campaign.ts");
export const routes = JSON.parse(readFileSync("tests/fixtures/whitebox-routes.json"));
export function replayCommands(route, onRelic) {
  // Record only public commands. Browser restore must reconstruct keys, items,
  // guardians, frenzy and scores from the original empty pack.
  const driver = new Driver(new GameEngine(campaignLevel(route.id, route.difficulty, route.seed), route));
  const commands = [];
  for (const key of route.inputs) {
    const step = driver.game.logicStep;
    const dir = { U: "up", D: "down", L: "left", R: "right" }[key];
    if (dir) commands.push([step, ["press", dir]], [step + 17, ["release", dir]]);
    else if (key === "E") commands.push([step, ["hammer"]]);
    else commands.push([step, ["cast", Number(key) - 1, driver.game.lockTarget(driver.visible)?.id ?? null]]);
    const hadRelic = driver.game.relicAcquiredThisRun;
    assert(driver.input(key));
    if (onRelic && !hadRelic && driver.game.relicAcquiredThisRun) onRelic({ step, key });
  }
  assert.equal(driver.game.result.stars, 3);

  return commands;
}
