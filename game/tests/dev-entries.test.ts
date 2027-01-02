/// <reference types="node" />
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

function sources(dir: string): string[] {
  const files: string[] = [];
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) files.push(...sources(path));
    else if (name.endsWith(".ts")) files.push(path);
  }
  return files;
}

describe("player-facing builds contain no developer or test entry points", () => {
  it("removes every debug route and mixed UI module", () => {
    for (const file of [
      "src/debug2d/DebugApp.ts",
      "src/debug2d/replay.ts",
      "src/data/levels/debugArena.ts",
      "src/style.css",
      "scripts/ui-smoke.mjs",
    ]) {
      expect(existsSync(file), file).toBe(false);
    }
    for (const file of sources("src")) {
      const source = readFileSync(file, "utf8");
      expect(source, file).not.toMatch(/\?mode=(?:2d|lab)\b/);
      expect(source, file).not.toMatch(/DebugApp|__DEV_ROUTES__|debugArena/);
    }
  });

  it("keeps production code free of native blocking dialogs", () => {
    for (const file of sources("src")) {
      const source = readFileSync(file, "utf8");
      expect(source, file).not.toMatch(/window\.(?:confirm|alert|prompt)\(/);
    }
  });

  it("uses only the canvas containers in the play shell", () => {
    const source = readFileSync("src/render/TempleApp.ts", "utf8");
    expect(source).toContain('<main id="temple"');
    expect(source).not.toMatch(/getElementById\("(?:atlas|pad|slots|menu|lesson|bench|mallet|pause)"\)/);
    expect(source).not.toMatch(/\?ui=dom|"ui"\s*\)\s*(?:===|!==)\s*"dom"/);
  });

  it("gates browser test hooks behind the dev-only branch", () => {
    for (const [file, marker] of [
      ["src/render/TempleApp.ts", "__temple"],
      ["src/render/pixi/PixiGameUI.ts", "__pixiHud"],
      ["src/render/pixi/PixiSanctuary.ts", "__pixiHub"],
    ]) {
      const source = readFileSync(file, "utf8");
      expect(source, file).toContain(marker);
      expect(source, file).toMatch(/import\.meta\.env\.DEV/);
    }
  });
});

describe("player-facing UI is rendered by Pixi, not DOM templates", () => {
  it("removes the legacy DOM interface modules and stylesheets", () => {
    for (const file of [
      "src/render/sanctuary.ts",
      "src/render/training.ts",
      "src/render/sanctuary.css",
      "src/render/training.css",
      "src/render/temple.css",
      "src/render/mobile.css",
      "src/render/qin.css",
      "src/render/pixi-hud.css",
    ]) {
      expect(existsSync(file), file).toBe(false);
    }
  });

  it("never queries or builds HUD DOM nodes from the Pixi renderers", () => {
    for (const file of ["src/render/pixi/PixiGameUI.ts", "src/render/pixi/PixiSanctuary.ts"]) {
      const source = readFileSync(file, "utf8");
      expect(source, file).not.toMatch(/getElementById|querySelector|innerHTML|classList|dataset/);
    }
  });
});
