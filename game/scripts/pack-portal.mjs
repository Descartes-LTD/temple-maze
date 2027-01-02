// Package a portal build for upload: validates dist, then writes a ZIP with
// index.html at its root to releases/<platform>/temple-maze-<platform>-<version>.zip.
//
// Run from game/ after `pnpm build` on a clean release branch:
//   node scripts/pack-portal.mjs
// The ZIP writer is dependency-free (deflate via node:zlib) so release branches
// never need to touch package.json or pnpm-lock.yaml for SDKs/tooling.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { deflateRawSync } from "node:zlib";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { extname, join, relative, resolve, sep } from "node:path";

// Known portal SDK hosts. Update this map when a new release branch is added;
// it proves the artifact carries only its own SDK.
const KNOWN_SDK_HOSTS = {
  gamemonetize: "api.gamemonetize.com",
  y8: "cdn.y8.com",
};
const REQUIRED_IDS = {
  gamemonetize: ["gameId"],
  y8: ["appId", "gameId"],
};

function fail(message) {
  console.error("pack-portal: " + message);
  process.exit(1);
}

const configFile = "portal.config.json";
if (!existsSync(configFile)) {
  fail("missing game/portal.config.json; baseline builds are not portal artifacts");
}
const portal = JSON.parse(readFileSync(configFile, "utf8"));
if (typeof portal.platform !== "string" || !portal.platform || portal.platform === "none") {
  fail('portal.config.json must name a platform (platform: "gamemonetize" | "y8")');
}
if (portal.base !== "./") fail('portal.config.json must set base "./" for sub-path hosting');
if (portal.offline !== false) fail("portal.config.json must set offline: false");
for (const key of REQUIRED_IDS[portal.platform] ?? []) {
  const value = portal[key];
  if (typeof value !== "string" || !value.trim() || /YOUR_|<[^>]+>|TODO/i.test(value)) {
    fail(`fill a real ${key} in portal.config.json`);
  }
}
const sdkHosts = portal.sdkHosts ?? (KNOWN_SDK_HOSTS[portal.platform] ? [KNOWN_SDK_HOSTS[portal.platform]] : []);
if (!sdkHosts.length) fail("unknown platform: add sdkHosts to portal.config.json or the KNOWN_SDK_HOSTS map");

const dist = resolve("dist");
if (!existsSync(join(dist, "index.html"))) fail("dist/index.html is missing; run pnpm build first");

// Artifacts must be reproducible from a commit: refuse a dirty tracked tree.
let commit = "unknown";
try {
  const repoRoot = resolve("..");
  const status = execFileSync("git", ["status", "--porcelain"], { cwd: repoRoot, encoding: "utf8" });
  if (status.trim()) fail("working tree is not clean; commit before packaging:\n" + status.trim());
  commit = execFileSync("git", ["rev-parse", "--short", "HEAD"], { cwd: repoRoot, encoding: "utf8" }).trim();
} catch (error) {
  if (error?.status === 1 || /working tree is not clean/.test(String(error?.message))) throw error;
  console.warn("pack-portal: git metadata unavailable; packaging without commit check");
}

const html = readFileSync(join(dist, "index.html"), "utf8");
if (/rel=["']manifest["']/.test(html)) fail("portal index.html still references the PWA manifest");
if (/\b(?:href|src)=["']\/(?!\/)/.test(html)) fail("portal index.html contains root-absolute URLs");
if (existsSync(join(dist, "sw.js"))) fail("portal build still contains sw.js while offline is false");

const TEXT_EXT = new Set([".html", ".js", ".css", ".json", ".txt", ".webmanifest"]);
const files = [];
function walk(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else if (entry.isFile()) {
      const name = relative(dist, full).split(sep).join("/");
      files.push({ name, data: readFileSync(full) });
    }
  }
}
walk(dist);
files.sort((a, b) => a.name.localeCompare(b.name));

// Portal review requires a release build without developer tools. The 2D
// debugger is code-split, so a stray DebugApp chunk means the portal build
// was not compiled with the developer routes disabled.
if (files.some((f) => /(^|\/)DebugApp[-.]/.test(f.name))) {
  fail("portal build contains the 2D debug arena chunk (DebugApp); rebuild with the portal config");
}

const text = files
  .filter((f) => TEXT_EXT.has(extname(f.name)))
  .map((f) => f.data.toString("utf8"))
  .join("\n");
for (const css of files.filter((f) => f.name.endsWith(".css"))) {
  if (/url\(["']?\/(?!\/)/.test(css.data.toString("utf8"))) fail(`root-absolute url() in ${css.name}`);
}
for (const host of sdkHosts) {
  if (!text.includes(host)) fail(`expected SDK host ${host} is not in the bundle; is the adapter included?`);
}
for (const [platform, host] of Object.entries(KNOWN_SDK_HOSTS)) {
  if (platform !== portal.platform && text.includes(host)) {
    fail(`found ${platform} SDK host (${host}) in a ${portal.platform} build`);
  }
}
const idValue = portal.gameId ?? portal.appId;
if (typeof idValue === "string" && !text.includes(idValue)) {
  fail(`configured id ${idValue} was not baked into the bundle`);
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();
function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function makeZip(entries) {
  const chunks = [];
  const central = [];
  let offset = 0;
  for (const { name, data } of entries) {
    const nameBuf = Buffer.from(name, "utf8");
    const compressed = deflateRawSync(data, { level: 9 });
    const crc = crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4); // version needed
    local.writeUInt16LE(0x0800, 6); // UTF-8 names
    local.writeUInt16LE(8, 8); // deflate
    local.writeUInt16LE(0, 10);
    local.writeUInt16LE(0x21, 12); // 1980-01-01, deterministic archive
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(compressed.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28);
    chunks.push(local, nameBuf, compressed);
    const cd = Buffer.alloc(46);
    cd.writeUInt32LE(0x02014b50, 0);
    cd.writeUInt16LE(20, 4);
    cd.writeUInt16LE(20, 6);
    cd.writeUInt16LE(0x0800, 8);
    cd.writeUInt16LE(8, 10);
    cd.writeUInt16LE(0, 12);
    cd.writeUInt16LE(0x21, 14);
    cd.writeUInt32LE(crc, 16);
    cd.writeUInt32LE(compressed.length, 20);
    cd.writeUInt32LE(data.length, 24);
    cd.writeUInt16LE(nameBuf.length, 28);
    cd.writeUInt16LE(0, 30);
    cd.writeUInt16LE(0, 32);
    cd.writeUInt16LE(0, 34);
    cd.writeUInt16LE(0, 36);
    cd.writeUInt32LE(0, 38);
    cd.writeUInt32LE(offset, 42);
    central.push(cd, nameBuf);
    offset += local.length + nameBuf.length + compressed.length;
  }
  const centralBuf = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(0, 4);
  end.writeUInt16LE(0, 6);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(centralBuf.length, 12);
  end.writeUInt32LE(offset, 16);
  end.writeUInt16LE(0, 20);
  return Buffer.concat([...chunks, centralBuf, end]);
}

const pkg = JSON.parse(readFileSync("package.json", "utf8"));
const version = pkg.version;
const outDir = resolve("..", "releases", portal.platform);
mkdirSync(outDir, { recursive: true });
const outFile = join(outDir, `temple-maze-${portal.platform}-${version}.zip`);
const zip = makeZip(files);
writeFileSync(outFile, zip);
const sha = createHash("sha256").update(zip).digest("hex");
console.log(`pack-portal: ${portal.platform} ${version} (commit ${commit})`);
console.log(`  ${files.length} files, ${zip.length} bytes, sha256 ${sha}`);
console.log(`  ${outFile}`);
