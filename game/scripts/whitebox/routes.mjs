import { mkdirSync, writeFileSync } from "node:fs";
import { runnerImport } from "vite";
const {
  module: { routes },
} = await runnerImport("./scripts/whitebox/sample.ts");
const data = routes();
mkdirSync("tests/fixtures", { recursive: true });
writeFileSync("tests/fixtures/whitebox-routes.json", JSON.stringify(data, null, 2) + "\n");
console.table(
  data.runs.map(({ difficulty, id, seed, steps, frenzyAt }) => ({ difficulty, id, seed, steps, frenzyAt })),
);
