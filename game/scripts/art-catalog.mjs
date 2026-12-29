// Export the P7 asset catalogue and verify it against the current procedural
// providers and dist bundle. With --build also reports gzip size of the shell.
import { mkdirSync, readFileSync, writeFileSync, readdirSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { runnerImport } from "vite";
const {
  module: { catalog },
} = await runnerImport("./src/render/procedural/catalog.ts");
const {
  module: { loadAssets, BUDGET },
} = await runnerImport("./src/render/assets.ts");
const meshes = await loadAssets();
const entries = catalog.entries.map((e) => {
  const geo = meshes[e.id];
  if (geo) return { ...e, actualTriangles: (geo.index?.count ?? geo.attributes.position.count) / 3 };
  if (e.id === "ui_shared_app_icon") {
    const files = ["/favicon.svg", "/temple-192.png", "/temple-512.png"];
    return { ...e, files, bytes: files.reduce((s, path) => s + readFileSync("public" + path).length, 0) };
  }
  if (e.source === "procedural") return e;
  return { ...e, bytes: readFileSync("public" + e.path).length };
});
const file = "../docs/p7/assets.json";
const json = JSON.stringify({ version: catalog.version, entries }, null, 2) + "\n";
if (process.argv.includes("--check")) {
  if (readFileSync(file, "utf8").replaceAll("\r\n", "\n") !== json)
    throw Error("Update manifest with pnpm art:export");
} else {
  mkdirSync("../docs/p7", { recursive: true });
  writeFileSync(file, json);
}
console.log(entries.length, "registered assets");
if (process.argv.includes("--build")) {
  const files = readdirSync("dist", { recursive: true, withFileTypes: true }).filter((f) => f.isFile());
  let bytes = 0,
    total = 0;
  for (const f of files) {
    const data = readFileSync(f.parentPath + "/" + f.name);
    const size = gzipSync(data).length;
    total += size;
    if (/\.(html|css|js|woff2|svg)$/.test(f.name)) bytes += size;
  }
  console.log("Shell including all JS chunks and font:", bytes, "gzip bytes. Total:", total);
  if (bytes > 2 * 1024 * 1024 || total > BUDGET.fileBytes) throw Error("Build exceeds transfer budget");
}
