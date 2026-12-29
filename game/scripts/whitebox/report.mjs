import { mkdirSync, writeFileSync } from "node:fs";
import { runnerImport } from "vite";

const {
  module: { sample },
} = await runnerImport("./scripts/whitebox/sample.ts");
const {
  module: { ITEM_TYPES },
} = await runnerImport("./src/core/config.ts");

function summary(rows) {
  const wins = rows.filter((r) => r.status === "cleared");
  const times = wins.map((r) => r.time).sort((a, b) => a - b);
  const percentile = (p) => times[Math.ceil(times.length * p) - 1] ?? "";
  const casts = rows.flatMap((r) => r.casts);
  const frenzy = rows.filter((r) => r.frenzy).length;
  const stars = wins.filter((r) => r.stars === 3).length;
  const rate = (n, d) => (d ? ((100 * n) / d).toFixed(2) : "");
  return {
    runs: rows.length,
    wins: wins.length,
    clearPct: rate(wins.length, rows.length),
    clearMedian: percentile(0.5),
    clearP90: percentile(0.9),
    catches: rows.reduce((sum, r) => sum + r.catches, 0),
    deaths: rows.filter((r) => r.status === "failed").length,
    timeouts: rows.filter((r) => r.status === "playing").length,
    threeStars: stars,
    threeStarPct: rate(stars, rows.length),
    threeStarGold: wins.filter((r) => r.stars === 3 && r.gold).length,
    frenzy,
    escapePct: rate(wins.length, frenzy),
    ...Object.fromEntries(ITEM_TYPES.map((type) => [type, casts.filter((c) => c === type).length])),
  };
}

function collect(count, old = false, start = 1, single = false) {
  return [0, 1, 2].flatMap((mode) => sample(count, mode, old, start, single));
}

const release = process.argv.includes("--release");
function baseline() {
  const paired = collect(12);
  const validation = collect(24, false, 13);
  return {
    before: collect(12, true),
    paired,
    validation,
    combined: [...paired, ...validation],
    single: collect(12, false, 1, true),
  };
}
// Reserve seeds outside the original calibration and validation sets.
const batches = release ? { release: collect(12, false, 37) } : baseline();
const output = [];
for (const [batch, rows] of Object.entries(batches)) {
  const add = (difficulty, id, profile, data) =>
    output.push({ batch, difficulty, id, profile, ...summary(data) });
  add("all", "all", "all", rows);
  for (const p of new Set(rows.map((r) => r.profile)))
    add(
      "all",
      "all",
      p,
      rows.filter((r) => r.profile === p),
    );
  for (const d of new Set(rows.map((r) => r.difficulty))) {
    const mode = rows.filter((r) => r.difficulty === d);
    add(d, "all", "all", mode);
    for (const id of new Set(mode.map((r) => r.id))) {
      const group = mode.filter((r) => r.id === id);
      add(d, id, "all", group);
      for (const p of new Set(group.map((r) => r.profile)))
        add(
          d,
          id,
          p,
          group.filter((r) => r.profile === p),
        );
    }
  }
}
const folder = release ? "../docs/p7" : "../docs/whitebox";
mkdirSync(folder, { recursive: true });
writeFileSync(
  folder + "/samples.csv",
  [Object.keys(output[0]), ...output.map(Object.values)].map((row) => row.join(",")).join("\n") + "\n",
);
console.table(output.filter((r) => r.id === "all" && r.profile === "all"));
