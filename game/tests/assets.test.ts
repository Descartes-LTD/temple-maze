/// <reference types="node" />
import { describe, expect, it } from "vitest";
import { existsSync, statSync, readFileSync } from "node:fs";
import { BUDGET, checkManifest, ids, loadAssets, manifest } from "../src/render/assets";
import { relicArt, relicModel } from "../src/render/procedural/relics";
import { kits } from "../src/render/procedural/temples";
import en from "../src/i18n/locales/en.json";
import zh from "../src/i18n/locales/zh-CN.json";
import { scores, sounds } from "../src/render/procedural/audio";
import { temples } from "../src/data/levels/balance";
import { worlds, worldFor, uniforms } from "../src/render/procedural/themes";
import { catalog } from "../src/render/procedural/catalog";
import { validateAssetManifest } from "../src/core/level";
import type { AssetManifest } from "../src/core/level";

describe("P1 asset manifest and geometry budgets", () => {
  it("gives every temple a distinct relic silhouette and matching illustrated slot", () => {
    const shapes = new Set<string>(),
      icons = new Set<string>();
    for (const temple of temples) {
      const mesh = relicModel(temple);
      const svg = relicArt(temple);
      expect(svg).toContain(`data-relic="${temple}"`);
      icons.add(svg.slice(svg.indexOf(">") + 1));
      shapes.add(mesh.attributes.position.array.join(","));
      mesh.dispose();
    }
    expect(icons.size).toBe(5);
    expect(shapes.size).toBe(5);
  });
  it("accepts static GLB replacements and rejects missing providers and duplicate names", () => {
    const data: AssetManifest = structuredClone(manifest);
    data.entries[0] = { ...data.entries[0], source: "original", path: "/assets/path.glb" };
    expect(checkManifest(data)).toEqual([]);
    data.entries[0].path = "/assets/missing.png";
    data.entries.push({ ...data.entries[0] });
    expect(checkManifest(data).join(" ")).toMatch(/duplicates/);
    expect(checkManifest(data).join(" ")).toMatch(/Invalid provider/);
    data.entries.splice(1, 1);
    expect(checkManifest(data).join(" ")).toMatch(/Missing asset/);
  });

  it("checks file existence, transfer budget and geometry limits", async () => {
    expect(checkManifest(manifest)).toEqual([]);
    let bytes = 0;
    for (const entry of manifest.entries) {
      if (entry.source === "procedural") continue;
      const path = "public" + entry.path;
      expect(existsSync(path), path).toBe(true);
      bytes += statSync(path).size;
    }
    expect(bytes).toBeLessThanOrEqual(BUDGET.fileBytes);
    const assets = await loadAssets();
    for (const id of ids) {
      const geo = assets[id];
      geo.computeBoundingSphere();
      expect(geo.boundingSphere!.radius, id).toBeGreaterThan(0);
      const triangles = (geo.index?.count ?? geo.attributes.position.count) / 3;
      const limit = id === "chr_explorer" ? 12000 : id === "grd_idol" ? 10000 : 2000;
      expect(triangles, id).toBeLessThanOrEqual(limit);
      expect(geo.attributes.color.count).toBe(geo.attributes.position.count);
    }
  });
});

describe("Themed art delivery", () => {
  it("pairs every guard model with both guide translations and its temple story", () => {
    const skins = temples.flatMap((theme) => uniforms[theme]);
    expect(new Set(skins).size).toBe(20);
    for (const locale of [en, zh]) {
      expect(Object.keys(locale.skins).sort()).toEqual([...skins].sort());
      expect(new Set(Object.values(locale.skins)).size).toBe(20);
      for (const id of temples) {
        expect(locale.story[id].trim().length).toBeGreaterThan(15);
        expect(uniforms[id]).toHaveLength(4);
      }
    }
  });
  it("gives each location its own score and registers its effects", () => {
    expect(worldFor("debug")).toBeUndefined();
    expect(new Set(worlds.map((w) => scores[w].melody.join(","))).size).toBe(worlds.length);
    for (const id of worlds) {
      const entries = catalog.entries.filter((e) => e.theme === id);
      expect(entries.filter((e) => "size" in e)).toHaveLength(2);
      const audio = entries.filter((e) => e.kind === "audio").map((e) => e.id);
      for (const cue of [...Object.keys(sounds), "theme", "wind", "pursuit", "steps", "frenzy"])
        expect(audio).toContain("audio_" + id + "_" + cue.replace("nearKey", "near_key"));
    }
  });
  it("builds each theme only when first used and reuses loaded geometry", async () => {
    const models = await loadAssets(manifest, true);
    for (const world of worlds) {
      const id = kits[world].relic;
      expect(Object.getOwnPropertyDescriptor(models, id)?.get).toBeDefined();
      const model = models[id];
      expect(models[id]).toBe(model);
      expect(Object.getOwnPropertyDescriptor(models, id)?.get).toBeUndefined();
    }
  });
  it("registers all providers, font permission, animations and budgets", async () => {
    expect(validateAssetManifest({ version: catalog.version, entries: [...catalog.entries] })).toEqual([]);
    let hero = 0;
    const geometries = await loadAssets(manifest, true);
    for (const e of catalog.entries) {
      expect(e.id).toMatch(/^(env|grd|chr|prop|vfx|ui|audio)_[a-z0-9_]+$/);
      expect(e.theme).toBeTruthy();
      if ("size" in e) expect(e.size).toBeLessThanOrEqual(1024);
      if ("notice" in e) {
        expect(readFileSync("public" + e.notice, "utf8")).toContain("SIL OPEN FONT LICENSE");
        expect(
          readFileSync("public" + e.path)
            .subarray(0, 4)
            .toString(),
        ).toBe("wOF2");
        expect(statSync("public" + e.path).size).toBeLessThan(250000);
      }
      if (!("triangles" in e)) continue;
      const mesh = geometries[e.id as keyof typeof geometries];
      const count = (mesh.index?.count ?? mesh.attributes.position.count) / 3;
      expect(count).toBeLessThanOrEqual(e.triangles!);
      if (e.id === "chr_explorer" || e.id === "grd_idol") continue;
      if (e.kind === "character") {
        hero += count * (e.id.endsWith("body") ? 1 : 2);
        expect(e.animations).toEqual(
          expect.arrayContaining(["idle", "turn", "move", "stop", "hammer", "use_item", "caught", "victory"]),
        );
      }
      if (e.kind === "guardian")
        expect(e.animations).toEqual(
          expect.arrayContaining(["patrol", "alert", "chase", "shatter", "respawn"]),
        );
    }
    for (const theme of worlds) {
      const kit = kits[theme];
      for (const id of Object.values(kit)) {
        expect(manifest.entries.find((e) => e.id === id)?.theme).toBe(theme);
      }
      expect(new Set([kit.red, kit.pink, kit.blue, kit.orange]).size).toBe(4);
    }
    expect(hero).toBeGreaterThan(0);
    expect(hero).toBeLessThan(12000);
  });
});
