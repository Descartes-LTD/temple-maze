import { describe, expect, it } from "vitest";
import { getCoinKeys, validateAssetManifest, validateLevel } from "../src/core/level";
import { pointKey } from "../src/core/grid";
import { debugArena } from "../src/data/levels/debugArena";

describe("level validation", () => {
  it("accepts the generated P0 debug arena", () => {
    const result = validateLevel(debugArena);
    expect(result.errors).toEqual([]);
    expect(result.ok).toBe(true);
    expect(debugArena.grid.length).toBe(31);
    expect(debugArena.grid[0]?.length).toBe(31);
    expect(debugArena.altars).toHaveLength(4);
    expect(debugArena.gemSpawns).toHaveLength(8);
  });

  it("derives coins from floor tiles minus special points", () => {
    const coins = getCoinKeys(debugArena);
    expect(coins.size).toBeGreaterThan(250);
    // start, altars, treasure spots, gems, item candidates and exit gates are not coins
    expect(coins.has(pointKey(debugArena.start))).toBe(false);
    for (const point of [
      ...debugArena.altars,
      ...debugArena.treasureSpots,
      ...debugArena.itemCandidates,
      ...debugArena.exitGates,
      ...debugArena.gemSpawns,
    ]) {
      expect(coins.has(pointKey(point))).toBe(false);
    }
  });

  it("allows a route to a collectible to pass through an altar", () => {
    const modified = structuredClone(debugArena);
    modified.altars[0] = { x: 3, y: 1 };
    expect(validateLevel(modified).errors).toEqual([]);
  });

  it("rejects a structurally incomplete level", () => {
    const broken = {
      ...debugArena,
      altars: debugArena.altars.slice(0, 3),
    };
    const result = validateLevel(broken);
    expect(result.ok).toBe(false);
    expect(result.errors.some((error) => error.includes("altars"))).toBe(true);
  });

  it("validates the reserved asset manifest schema", () => {
    const errors = validateAssetManifest({
      version: 1,
      entries: [
        {
          id: "placeholder.hero",
          kind: "character",
          path: "procedural:hero",
          source: "procedural",
          license: "original",
          version: "0.1.0",
        },
      ],
    });
    expect(errors).toEqual([]);
    expect(
      validateAssetManifest({
        version: 1,
        entries: [
          {
            id: "x",
            kind: "prop",
            path: "x.glb",
            source: "licensed",
            license: "",
            version: "0.1.0",
          },
        ],
      }),
    ).not.toEqual([]);
  });
});
