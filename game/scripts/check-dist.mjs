// Post-build guard: player artifacts must not contain test hooks, debug routes,
// removal-only debug UI, source maps or test tooling.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";

const dist = resolve("dist");
if (!statSync(dist).isDirectory()) throw new Error("dist/ is missing; run pnpm build first");

const textExtensions = new Set([".html", ".js", ".css", ".json", ".txt", ".webmanifest", ".svg"]);
const forbiddenMarkers = [
  "__pixiHub",
  "__pixiHud",
  "__temple",
  "__DEV_ROUTES__",
  "DebugApp",
  "debug2d",
  "debugArena",
  "mode=2d",
  "mode=lab",
  "watch-clear",
  "watch-fail",
  "Watch clear",
  "Watch failure",
  "Replay ×8",
  "2D lab",
  "2D arena",
  "2D 调试场",
  "调试竞技场",
  "规则调试",
  "P0.5 Rule Debug",
  "visibilityNote",
  "playerTile",
  "debug.playerTile",
  "debug.restartHint",
  "debug.replayClear",
  "debug.replayFail",
  "debug.replaying",
  "debug.newRun",
  "debug.controls",
  "debug.difficulty",
  "debug.hammerHint",
  "playwright",
  "vitest",
  "sourceMappingURL",
];
const failures = [];

function walk(dir) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    const rel = relative(dist, path).split(sep).join("/");
    if (statSync(path).isDirectory()) {
      if (/(^|\/)(?:tests?|scripts?|src|node_modules)(\/|$)/.test(rel)) failures.push(`test/source directory in dist: ${rel}`);
      walk(path);
      continue;
    }
    if (/\.map$/.test(name)) failures.push(`source map in dist: ${rel}`);
    if (/(^|\/)(?:DebugApp|debugArena|replay)(?:[-.]|\.)/i.test(name)) failures.push(`debug/test file in dist: ${rel}`);
    if (!textExtensions.has(name.slice(name.lastIndexOf(".")))) continue;
    const text = readFileSync(path, "utf8");
    for (const marker of forbiddenMarkers) {
      if (text.includes(marker)) failures.push(`${marker} in ${rel}`);
    }
  }
}
walk(dist);
if (failures.length) {
  console.error("dist check failed:\n  " + failures.join("\n  "));
  process.exit(1);
}
console.log("dist check passed: no test bridges, debug routes, debug chunks, source maps or test tooling");
