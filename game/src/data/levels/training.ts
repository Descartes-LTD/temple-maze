import type { ItemStack, ItemType, LevelDefinition, Point } from "../../core/types";

export const trials = ["walk", "quiet", "doll", "tools", "hammer", "craft", "relic", "escape"] as const;
export type Trial = (typeof trials)[number];

interface Room {
  rows: string[];
  gate: NonNullable<LevelDefinition["lesson"]>["gate"];
  speed?: number;
  sense?: number;
  supplies?: ItemType[];
}

const drill = [
  "#########",
  "#...#####",
  "#A.#A####",
  "#.##.####",
  "#.##.####",
  "#.##P####",
  "#.......#",
  "#.#####.#",
  "#########",
];

function room(trial: Trial, stage: number): Room {
  switch (trial) {
    case "walk":
      return {
        gate: "collect",
        rows: [
          "#########",
          "#########",
          "##c.g.c##",
          "##.###.##",
          "##c###c##",
          "##.###.##",
          "##P...g##",
          "######.##",
          "######X##",
        ],
      };
    case "quiet":
      return {
        gate: "open",
        sense: 1,
        speed: 0.16,
        supplies: ["lightFoot"],
        rows: [
          "#####X#####",
          "#####.#####",
          "#.........#",
          "#.###.###.#",
          "#.A.......#",
          "#.###.###.#",
          "#.###.###.#",
          "#.###.###.#",
          "#....P....#",
          "###########",
          "###########",
        ],
      };
    case "doll":
      return {
        gate: "doll",
        sense: 5,
        speed: 0.3,
        rows: [
          "####X####",
          "####.####",
          "##.....##",
          "##.#.#.##",
          "##.#A#.##",
          "##.#.#.##",
          "##..P..##",
          "#########",
          "#########",
        ],
      };
    case "tools":
      return {
        gate: "none",
        sense: 5,
        speed: 0.25,
        rows: stage === 0 ? drill : drill.map((row) => row.replace("#A.#", "#..#")),
        supplies: [(["phase", "trap", "smoke", "speed"] as const)[stage]],
      };
    case "hammer":
      return {
        gate: "none",
        sense: 4,
        speed: 0.2,
        supplies: ["petrify"],
        rows: [
          "#########",
          "##.....##",
          "##.###.##",
          "##.#A#.##",
          "##.#.#.##",
          "##.#P#.##",
          "##.....##",
          "#########",
          "#########",
        ],
      };
    case "craft":
      return {
        gate: "none",
        rows: [
          "#########",
          "#.......#",
          "#.##.##.#",
          "#.......#",
          "#...P...#",
          "#.......#",
          "#.##.##.#",
          "#.......#",
          "#########",
        ],
      };
    case "relic":
      return {
        gate: "none",
        sense: 4,
        speed: 0.12,
        rows: [
          "#########",
          "#########",
          "##.....##",
          "##.###.##",
          "##.#W#.##",
          "##A...A##",
          "####K####",
          "####P####",
          "#########",
        ],
      };
    case "escape":
      return {
        gate: "collect",
        sense: 3,
        speed: 0.48,
        rows: [
          stage ? "#########" : "####X####",
          "####.####",
          "##.....##",
          stage ? "##.###.##" : "##.#.#.##",
          stage ? "##..g...X" : "##..c..##",
          "##.#.#.##",
          "##A.P..##",
          "#########",
          "#########",
        ],
      };
  }
}

export function trainingRoom(trial: Trial, stage: number) {
  const spec = room(trial, stage);
  const points = (marker: string): Point[] =>
    spec.rows.flatMap((row, y) =>
      Array.from(row, (char, x) => ({ char, x }))
        .filter((p) => p.char === marker)
        .map(({ x }) => ({ x, y })),
    );
  const level: LevelDefinition = {
    id: `trial-${trial}-${stage}`,
    levelNumber: 1,
    theme: "training",
    nameKey: "training." + trial + ".name",
    grid: spec.rows.map((row) => row.replace("W", "#").replace(/[^#]/g, ".")),
    start: points("P")[0],
    altars: points("A"),
    gemSpawns: points("g").map((p) => ({ ...p, grade: 0 })),
    treasureSpots: points("K"),
    hiddenWallCandidates: points("W"),
    exitGates: points("X"),
    itemCandidates: [],
    baseParams: {
      detectRange: spec.sense ?? 2,
      chaseRange: 9,
      guardianSpeed: spec.speed ?? 0.3,
      parTimeSeconds: 60,
    },
    lesson: { coins: points("c"), gate: spec.gate },
  };
  const initialItems: ItemStack[] = (spec.supplies ?? []).map((type) => ({
    type,
    grade: type === "lightFoot" ? 4 : type === "smoke" ? 2 : 0,
    count: 1,
  }));
  return { level, initialItems };
}
