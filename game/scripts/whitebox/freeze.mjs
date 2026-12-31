// Regenerate (or with --check, verify) the five frozen Normal/Hard layouts from
// data/levels/balance.ts and write the human-readable whitebox map sheet.
// The generated JSON must be committed together with its seed and loop ratio.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { runnerImport } from "vite";

const {
  module: { temples, layoutSpec },
} = await runnerImport("./src/data/levels/balance.ts");
const {
  module: { generateLevel },
} = await runnerImport("./src/core/levelGenerator.ts");
const dir = "src/data/levels/frozen";
const check = process.argv.includes("--check");
if (!check) mkdirSync(dir, { recursive: true });
const {
  module: { getCoinKeys },
} = await runnerImport("./src/core/level.ts");
const pages = [];
const names = JSON.parse(readFileSync("src/i18n/locales/zh-CN.json", "utf8")).temple;
for (const id of temples) {
  const spec = layoutSpec(id, "normal", 0);
  const { baseParams, ...layout } = generateLevel(spec);
  const data = { seed: spec.seed, extraLoopRatio: spec.extraLoopRatio, layout };
  const file = `${dir}/${id}.json`;
  const json = JSON.stringify(data, null, 2) + "\n";
  if (check) {
    if (readFileSync(file, "utf8").replaceAll("\r\n", "\n") !== json) throw Error("Layout drift: " + file);
  } else writeFileSync(file, json);
  console.log(id, spec.seed, layout.grid.length);
  const cells = layout.grid.map((row) => [...row].map((c) => (c === "#" ? " " : "·")));
  const markers = [
    ["S", [layout.start]],
    ["A", layout.altars],
    ["T", layout.treasureSpots],
    ["?", layout.hiddenWallCandidates],
    ["◆", layout.gemSpawns],
    ["+", layout.itemCandidates],
    ["★", layout.rewardSpots],
    ["E", layout.exitGates],
  ];
  for (const [label, points] of markers) for (const p of points) cells[p.y][p.x] = label;
  pages.push(`<article id="${id}"><h2>0${layout.levelNumber}　${names[id]}</h2>
  <p>${spec.width} × ${spec.width}　种子 ${spec.seed}　金币 ${getCoinKeys(layout).size}　宝石 8</p>
  <div class="grid" style="--n:${spec.width}">${cells
    .flat()
    .map((c) => (c === " " ? "<i></i>" : `<b data-k="${c}">${c}</b>`))
    .join("")}</div>
  <p>左上角为 (0, 0)　每格 2 米　横向为 x，纵向为 y</p></article>`);
}

const plan = `<!doctype html>
<html lang="zh-CN"><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Relic Vigil · 固定关卡图纸</title>
<style>
body{background:#0a1922;color:#dfede9;max-width:820px;margin:2em auto;padding:0 4vw;font:16px/1.6 system-ui}
nav{display:flex;flex-wrap:wrap;gap:1em}a,h2{color:#ffc77a}p{color:#bfd7d9}
article{margin:3em 0;break-inside:avoid} .grid{display:grid;grid-template-columns:repeat(var(--n),1fr);background:#091219;container-type:inline-size}
i,b{aspect-ratio:1;display:grid;place-items:center}
b{background:#234650;color:#ffe089;font:700 calc(73cqw / var(--n))/1 monospace}
b[data-k="A"]{color:#ff9292}b[data-k="◆"]{color:#86e7ff}b[data-k="?"]{color:#e8b6fd;background:#311d49}
b[data-k="E"],b[data-k="S"]{background:#9ce5cf;color:#0c2842}b[data-k="★"]{background:#9c4626}
b[data-k="+"]{color:white}b[data-k="T"]{background:#554433}
</style><h1>固定关卡图纸</h1>
<nav>${temples.map((id) => `<a href="#${id}">${names[id]}</a>`).join("")}</nav>
<p>S 起点　A 祭坛　· 金币　◆ 宝石　★ 奖励台<br>T 藏宝候选　? 隐藏墙候选　+ 道具台候选　E 出口候选</p>
${pages.join("\n")}</html>\n`;
const file = "../docs/whitebox/maps.html";
if (check) {
  if (readFileSync(file, "utf8").replaceAll("\r\n", "\n") !== plan) throw Error("Map sheet drift");
} else {
  mkdirSync("../docs/whitebox", { recursive: true });
  writeFileSync(file, plan);
}
