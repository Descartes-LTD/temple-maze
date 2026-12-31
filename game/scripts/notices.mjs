// Build public/notices.txt from the runtime dependency licences. With --check
// it fails if the committed notice file is stale (used by pnpm build).
import { readFileSync, writeFileSync } from "node:fs";
const pkg = JSON.parse(readFileSync("package.json", "utf8"));
const credits = [
  "Relic Vigil",
  "Models, illustrations and synthesized audio: Relic Vigil original",
  "Noto Serif SC (Adobe / Google), subset by Relic Vigil, SIL Open Font License 1.1. See /fonts/OFL.txt.",
];
for (const name of Object.keys(pkg.dependencies)) {
  const dir = "node_modules/" + name;
  const { version, license } = JSON.parse(readFileSync(dir + "/package.json", "utf8"));
  const terms = readFileSync(dir + "/LICENSE", "utf8");
  if (!terms.includes("Copyright") || license !== "MIT") throw Error("Review license for " + name);
  credits.push(name + " " + version + " (" + license + ")\n" + terms.trim());
}
const file = "public/notices.txt";
const next = credits.join("\n\n").replaceAll("\r\n", "\n") + "\n";
if (process.argv.includes("--check")) {
  if (readFileSync(file, "utf8").replaceAll("\r\n", "\n") !== next)
    throw Error("Run node scripts/notices.mjs");
} else writeFileSync(file, next);
