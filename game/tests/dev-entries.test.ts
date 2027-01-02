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

describe("player-facing UI has no developer route entries", () => {
  it("does not render links to the lab or the 2D debug arena", () => {
    for (const file of sources("src/render")) {
      const source = readFileSync(file, "utf8");
      expect(source, file).not.toMatch(/href=["'`]\?mode=(?:lab|2d)/);
    }
  });

  it("keeps the developer routes behind the build-time portal flag", () => {
    expect(readFileSync("src/main.ts", "utf8")).toMatch(/const devRoutes = __DEV_ROUTES__;/);
    expect(readFileSync("vite.config.ts", "utf8")).toMatch(/__DEV_ROUTES__: JSON\.stringify\(!isPortal\)/);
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

  it("only keeps the canvas root container in the play shell", () => {
    const source = readFileSync("src/render/TempleApp.ts", "utf8");
    expect(source).toContain('<main id="temple"');
    expect(source).not.toMatch(/getElementById\("(?:atlas|pad|slots|menu|lesson|bench|mallet|pause)"\)/);
    expect(source).not.toMatch(/\?ui=dom|"ui"\s*\)\s*(?:===|!==)\s*"dom"/);
  });
});
