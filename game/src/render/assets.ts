/**
 * Procedural asset registry and loader.
 *
 * Geometry is generated from code and baked into per-family meshes with vertex
 * colours, then batched by TempleScene. External static GLBs are a replacement
 * path: each manifest entry keeps its ID and must provide source, licence and
 * budget metadata. `loadAssets(data, lazy)` validates providers; procedural
 * entries build locally (lazy getters defer non-lab families), while
 * non-procedural entries are fetched through GLTFLoader.
 */
import * as T from "three";
import { worldShapes, kits } from "./procedural/temples";
import { worlds, type World } from "./procedural/themes";
import { box, drum, gem, part, model } from "./procedural/geometry";
import { qinShapes } from "./procedural/qin";
import { actors } from "./procedural/actors";
import type { AssetManifest, AssetManifestEntry } from "../core/level";
import { validateAssetManifest } from "../core/level";

export const BUDGET = { triangles: 150000, calls: 120, fileBytes: 8 * 1024 * 1024 };
export const palette = {
  sky: 0x0d1922,
  stone: 0x476164,
  cap: 0x78918b,
  dark: 0x24373b,
  grout: 0x16282d,
  tile: 0x948d78,
  gold: 0xe29f41,
  bright: 0xffe391,
  jade: 0x51eed4,
};
const p = palette;
// All providers return one mesh in metres with a ground-level pivot.
// Parts are baked into vertex colours so a whole family takes one draw.
const shapes = {
  ...worldShapes,
  ...qinShapes,
  ...actors,
  env_path: () => model(part(box(1.97, 0.18, 1.97), p.tile, -0.09)),
  env_wall: () =>
    model(
      part(box(1.97, 0.9, 1.97), p.dark, 0.45),
      ...[0, 1, 2].map((i) =>
        part(box(1.994, 0.282, 1.994), [0x3f575b, p.stone, 0x516c6b][i], 0.15 + 0.3 * i),
      ),
      part(box(2, 0.06, 2), p.dark, 0.904),
      part(box(1.98, 0.07, 1.98), p.cap, 0.965),
      part(box(1.81, 0.025, 1.81), 0x687f78, 1.01),
    ),
  env_pillar: () =>
    model(
      part(box(1.92, 0.98, 1.92), p.dark, 0.49),
      part(box(1.98, 0.045, 1.98), 0x947047, 0.84),
      part(box(2, 0.09, 2), p.cap, 0.97),
      part(box(1.66, 0.05, 1.66), p.stone, 1.04),
      part(box(0.89, 0.02, 0.89).rotateY(Math.PI / 4), 0x997e52, 1.07),
      part(box(0.69, 0.025, 0.69).rotateY(Math.PI / 4), p.dark, 1.08),
      ...[-1, 1].flatMap((s) => [
        part(box(0.09, 0.72, 1.96), 0x5d726c, 0.44, s * 0.77),
        part(box(1.96, 0.72, 0.09), 0x5d726c, 0.44, 0, s * 0.77),
      ]),
      part(box(0.26, 0.035, 0.26).rotateY(Math.PI / 4), p.gold, 1.1),
    ),
  env_moss: () =>
    model(
      ...[0, 1, 2, 3, 4].map((i) =>
        part(
          new T.ConeGeometry(0.16, 0.55 + (i % 3) * 0.13, 4).rotateZ((i - 2) * 0.43),
          [0x498362, 0x82ab61, 0x39664b][i % 3],
          0.2,
          (2 - i) * 0.12,
          0.1 * (i % 2),
        ),
      ),
    ),
  env_fire: () =>
    model(
      part(box(0.2, 0.25, 0.55), p.dark, 0.24, 0, -0.21),
      part(drum(0.15, 0.68, 0.1), 0x5f402d, 0.34),
      part(drum(0.13, 0.26, 0.31), p.gold, 0.77),
      part(gem(0.25).scale(0.85, 1.7, 0.85), 0xff9526, 1.22),
      part(gem(0.1), p.bright, 1.62),
    ),
  chr_explorer: () =>
    model(
      ...[-1, 1].flatMap((s) => [
        part(box(0.32, 0.36, 0.43), 0x432c27, 0.2, s * 0.21),
        part(drum(0.17, 0.52, 0.21).rotateZ(0.2 * s), 0xe2a747, 0.78, s * 0.48),
      ]),
      part(drum(0.43, 0.67, 0.52), 0xc27128, 0.69),
      part(box(0.89, 0.16, 0.82), 0x51352d, 0.6),
      part(box(0.58, 0.62, 0.27), 0x804427, 0.89, 0, -0.47),
      part(box(0.49, 0.12, 0.29), p.gold, 1.02, 0, -0.48),
      part(drum(0.52, 0.21, 0.44), 0xd83d23, 1.09),
      part(box(0.28, 0.66, 0.12).rotateZ(-0.38), 0xd83d23, 0.87, 0.38, -0.52),
      part(drum(0.38, 0.54, 0.42), 0xf9bf82, 1.38),
      ...[-1, 1].map((s) => part(box(0.085, 0.14, 0.1), 0x33221d, 1.37, s * 0.16, 0.35)),
      part(drum(0.74, 0.12, 0.72, 12), 0xfac568, 1.62),
      part(drum(0.53, 0.28, 0.39), 0xeaa749, 1.78),
      part(drum(0.545, 0.105, 0.516), 0x7c4429, 1.72),
      part(box(0.19, 0.15, 0.1), p.gold, 1.72, 0, 0.52),
    ),
  grd_idol: () =>
    model(
      part(drum(0.58, 1, 0.45, 6), 0xffffff, 0.65),
      part(box(1.14, 0.76, 0.91), 0xffffff, 1.34),
      part(box(0.96, 0.32, 0.96), 0x282433, 1.37),
      ...[-1, 1].flatMap((s) => [
        part(box(0.23, 0.125, 0.99), 0xffffff, 1.39, 0.24 * s),
        part(drum(0.18, 0.6, 0.025, 4).rotateZ(-0.33 * s), 0xffda8b, 1.91, 0.45 * s),
      ]),
    ),
  prop_coin: () =>
    model(
      part(drum(0.31, 0.116, 0.31, 12).rotateX(Math.PI / 2), 0xffb420, 0.52),
      part(drum(0.237, 0.13, 0.237, 12).rotateX(Math.PI / 2), 0xffec87, 0.52),
      part(box(0.18, 0.18, 0.15).rotateZ(Math.PI / 4), 0xd28413, 0.52),
    ).rotateX(-0.38),
  prop_gem: () => model(part(gem(0.46).scale(1, 1.45, 1), 0xffffff, 0.88)),
  prop_stand: () =>
    model(
      part(drum(0.62, 0.06), p.dark, 0.03),
      part(drum(0.54, 0.04), p.gold, 0.08),
      part(drum(0.48, 0.04), p.stone, 0.12),
      part(box(0.6, 0.55, 0.6), p.jade, 0.64),
      part(box(0.12, 0.58, 0.63), p.bright, 0.64),
      part(box(0.63, 0.58, 0.12), p.bright, 0.64),
    ),
  prop_altar: () =>
    model(
      part(new T.RingGeometry(0.56, 0.88, 8).rotateX(-Math.PI / 2), p.dark, 0.012),
      part(new T.RingGeometry(0.64, 0.78, 8).rotateX(-Math.PI / 2), 0xffffff, 0.018),
      part(new T.RingGeometry(0.24, 0.48, 4).rotateX(-Math.PI / 2), 0xffffff, 0.012),
    ),
  prop_gate: () =>
    model(
      ...[-1, 1].flatMap((s) => [
        part(box(0.36, 2.34, 0.64), p.stone, 1.17, 0.83 * s),
        part(box(0.48, 0.15, 0.72), p.gold, 2.22, 0.83 * s),
      ]),
      part(box(2.36, 0.31, 0.9), p.dark, 2.5),
      part(box(1.8, 0.12, 0.94), p.gold, 2.6),
      part(gem(0.29), p.jade, 2.49, 0, 0.49),
    ),
  prop_key: () =>
    model(
      part(new T.TorusGeometry(0.26, 0.083, 6, 12), p.bright, 1.21),
      part(box(0.14, 0.76, 0.14), p.gold, 0.64),
      part(box(0.31, 0.16, 0.15), p.bright, 0.35, 0.12),
    ),
  prop_trap: () =>
    model(
      part(drum(0.61, 0.06), p.dark, 0.04),
      ...[0, 1, 2, 3, 4, 5].map((i) =>
        part(
          drum(0.115, 0.39, 0.01, 4),
          0xffb968,
          0.22,
          0.48 * Math.cos((i * Math.PI) / 3),
          0.48 * Math.sin((i * Math.PI) / 3),
        ),
      ),
    ),
  vfx_ring: () => model(part(new T.RingGeometry(0.956, 1, 48).rotateX(-Math.PI / 2), 0xffffff)),
  vfx_mist: () => model(part(new T.IcosahedronGeometry(0.95, 1), 0xffffff, 0.65)),
};
export type AssetId = keyof typeof shapes;
export const ids = Object.keys(shapes) as AssetId[];
const kinds = { env: "environment", chr: "character", grd: "guardian", prop: "prop", vfx: "vfx" } as const;
// Keep P5 mesh IDs stable for the explorer, tools and collectibles shared by every site.
const themeById = new Map<string, World>();
for (const theme of worlds) for (const id of Object.values(kits[theme])) themeById.set(id, theme);
export const assetGroup = (id: AssetId) => themeById.get(id) ?? (id.includes("_qin_") ? "common" : "lab");
export const manifest: AssetManifest = {
  version: 4,
  entries: ids.map((id) => ({
    id,
    kind: kinds[id.split("_")[0] as keyof typeof kinds],
    path: "procedural:" + id,
    license: "Relic Vigil original",
    source: "procedural",
    version: worlds.some((w) => kits[w].relic === id)
      ? "7.0"
      : id in worldShapes
        ? "6.0"
        : id.includes("_qin_")
          ? "5.0"
          : "1.0",
    theme: themeById.get(id) ?? "shared",
    triangles: id.startsWith("chr_") ? 12000 : id.startsWith("grd_") ? 10000 : 2000,
    animations: id.startsWith("chr_qin")
      ? ["idle", "move", "stop", "turn", "use_item", "hammer", "caught", "victory"]
      : id.startsWith("grd_") && id !== "grd_idol"
        ? ["patrol", "alert", "chase", "petrify", "chaos", "phase", "trap", "shatter", "respawn"]
        : [],
  })),
};

export function checkManifest(data: AssetManifest) {
  const errors = validateAssetManifest(data);
  for (const id of ids) if (!data.entries.some((e) => e.id === id)) errors.push("Missing asset " + id);
  for (const e of data.entries) {
    if (!ids.includes(e.id as AssetId)) errors.push("Unknown asset " + e.id);
    if (e.source === "procedural" ? e.path !== "procedural:" + e.id : !/^\/assets\/.+\.glb$/i.test(e.path))
      errors.push("Invalid provider for " + e.id);
  }
  return errors;
}

async function geometry(entry: AssetManifestEntry) {
  if (entry.source === "procedural") return shapes[entry.id as AssetId]();
  const { GLTFLoader } = await import("three/addons/loaders/GLTFLoader.js");
  const gltf = await new GLTFLoader().loadAsync(entry.path);
  gltf.scene.updateMatrixWorld(true);
  const parts: T.BufferGeometry[] = [];
  gltf.scene.traverse((obj) => {
    if (!(obj instanceof T.Mesh)) return;
    const g = obj.geometry.clone().applyMatrix4(obj.matrixWorld);
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!g.attributes.uv)
      g.setAttribute("uv", new T.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    for (const k in g.attributes) if (!["position", "normal", "uv"].includes(k)) g.deleteAttribute(k);
    parts.push(part(g, obj.material.color?.getHex() ?? 0xffffff));
  });
  if (!parts.length) throw new Error("Empty GLB: " + entry.id);
  return model(...parts);
}

export async function loadAssets(data = manifest, lazy = false) {
  const errors = checkManifest(data);
  if (errors.length) throw new Error(errors.join(", "));
  const assets = {} as Record<AssetId, T.BufferGeometry>;
  await Promise.all(
    data.entries.map(async (e) => {
      const id = e.id as AssetId;
      if (lazy && e.source === "procedural" && assetGroup(id) !== "lab") {
        Object.defineProperty(assets, id, {
          enumerable: true,
          configurable: true,
          get() {
            const mesh = shapes[id]();
            Object.defineProperty(assets, id, { value: mesh, enumerable: true });
            return mesh;
          },
        });
      } else assets[id] = await geometry(e);
    }),
  );
  return assets;
}
