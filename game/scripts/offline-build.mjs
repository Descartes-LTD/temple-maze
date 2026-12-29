// Post-build step: inject the exact dist file list and a content-derived cache
// name into the service-worker template so production can boot offline.
import { readFileSync, writeFileSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";
const template = readFileSync("scripts/service-worker.js", "utf8");
const files = readdirSync("dist", { recursive: true, withFileTypes: true })
  .filter((f) => f.isFile() && f.name !== "sw.js")
  .map((f) => (f.parentPath + "/" + f.name).replaceAll("\\", "/").slice(4))
  .sort();
const hash = createHash("sha256").update(template);
for (const file of files) hash.update(file).update(readFileSync("dist" + file));
const version = "temple-maze-shell-" + hash.digest("hex").slice(0, 16);
writeFileSync(
  "dist/sw.js",
  `const VERSION=${JSON.stringify(version)}, FILES=${JSON.stringify(files)};\n` + template,
);
console.log(version, files.length, "offline files");
