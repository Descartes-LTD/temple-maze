/// <reference types="node" />
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("player-facing UI has no developer route entries", () => {
  it("does not render links to the lab or the 2D debug arena", () => {
    for (const file of ["src/render/ui.ts", "src/render/sanctuary.ts"]) {
      const source = readFileSync(file, "utf8");
      expect(source, file).not.toMatch(/href=["'`]\?mode=(?:lab|2d)/);
    }
  });

  it("keeps the developer routes behind the build-time portal flag", () => {
    expect(readFileSync("src/main.ts", "utf8")).toMatch(/const devRoutes = __DEV_ROUTES__;/);
    expect(readFileSync("vite.config.ts", "utf8")).toMatch(/__DEV_ROUTES__: JSON\.stringify\(!isPortal\)/);
  });
});
