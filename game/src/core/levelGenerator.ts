import { BASE_FOOTSTEP_RADIUS } from "./config";
import {
  ALL_DIRECTIONS,
  bfsDistances,
  distanceFromMap,
  inBounds,
  isFloor,
  manhattan,
  neighbor,
  pointKey,
} from "./grid";
import { validateLevel } from "./level";
import { Rng } from "./rng";
import type { GemSpawn, LevelBaseParams, LevelDefinition, Point } from "./types";

const LANE_SPACING = 4;
const EDGE = 1;
const DEFAULT_EXTRA_LOOP_RATIO = 0.35;
const DEFAULT_TREASURE_SPOTS = 5;
const DEFAULT_ITEM_CANDIDATES = 12;
const DEFAULT_HIDDEN_WALL_CANDIDATES = 6;
const MAX_GENERATION_ATTEMPTS = 24;
let lastRejectStage = "none";

// Altars are walkable. Also leave a way around them when guards respawn.
function hasRoutesAroundAltars(grid: string[], start: Point, altars: Point[]): boolean {
  const blocked = new Set(altars.map(pointKey));
  const walkable = (p: Point) => isFloor(grid, p) && !blocked.has(pointKey(p));
  const reachable = bfsDistances(grid, start, walkable);
  for (let y = 0; y < grid.length; y++) {
    for (let x = 0; x < grid[y].length; x++) {
      if (walkable({ x, y }) && reachable[y][x] < 0) return false;
    }
  }
  return true;
}

export interface LevelGeneratorSpec {
  seed: number;
  width: number;
  height: number;
  levelNumber: LevelDefinition["levelNumber"];
  id: string;
  theme: string;
  nameKey: string;
  baseParams: LevelBaseParams;
  /** Fraction of unused grid edges opened before checking detours. */
  extraLoopRatio?: number;
  treasureSpotCount?: number;
  /** Optional one-tile supply alcoves outside the collection routes. */
  rewardAlcoves?: 0 | 1 | 2;
  itemCandidateCount?: number;
  hiddenWallCandidateCount?: number;
}

interface CoarseEdge {
  a: number;
  b: number;
  key: string;
}

interface CoarseGraph {
  lanesX: number[];
  lanesY: number[];
  nx: number;
  ny: number;
  edges: CoarseEdge[];
  selected: Set<string>;
  exitNodeIds: Set<number>;
  exitGates: Point[];
  landmarks: Set<number>;
}

function edgeKey(a: number, b: number): string {
  return a < b ? `${a}-${b}` : `${b}-${a}`;
}

function nodeId(nx: number, ix: number, iy: number): number {
  return iy * nx + ix;
}

function nodeIndex(nx: number, id: number): { ix: number; iy: number } {
  return { ix: id % nx, iy: Math.floor(id / nx) };
}

function nodePoint(graph: Pick<CoarseGraph, "lanesX" | "lanesY" | "nx">, id: number): Point {
  const { ix, iy } = nodeIndex(graph.nx, id);
  return { x: graph.lanesX[ix] as number, y: graph.lanesY[iy] as number };
}

function buildLanes(size: number): number[] {
  const lanes: number[] = [];
  for (let p = EDGE; p <= size - 2; p += LANE_SPACING) lanes.push(p);
  // Stretch the final span on non-standard sizes so the exit corridor
  // never contains extra floor tiles (which would turn into required coins).
  lanes[lanes.length - 1] = size - 2;
  return lanes;
}

// Keep the interior connected even if a single junction is occupied.
// Adding a detour cannot invalidate an earlier junction's bypass.
function connectDetours(count: number, edges: CoarseEdge[], selected: Set<string>, rng: Rng): void {
  const links = Array.from({ length: count }, () => [] as number[]);
  const connect = ({ a, b }: CoarseEdge) => {
    links[a].push(b);
    links[b].push(a);
  };
  for (const edge of edges) if (selected.has(edge.key)) connect(edge);

  const seen = new Set<number>();
  for (let blocked = 0; blocked < count; blocked++) {
    const queue = [links[blocked][0]];
    seen.clear();
    seen.add(queue[0]);
    let head = 0;
    while (seen.size < count - 1) {
      while (head < queue.length) {
        const node = queue[head++];
        for (const next of links[node]) {
          if (next === blocked || seen.has(next)) continue;
          seen.add(next);
          queue.push(next);
        }
      }
      if (seen.size === count - 1) break;

      // The complete rectangular lattice always has a crossing edge.
      const options = edges.filter(
        ({ a, b }) => a !== blocked && b !== blocked && seen.has(a) !== seen.has(b),
      );
      const edge = rng.pick(options);
      selected.add(edge.key);
      connect(edge);
      const next = seen.has(edge.a) ? edge.b : edge.a;
      seen.add(next);
      queue.push(next);
    }
  }
}

function degreeOf(edges: CoarseEdge[], selected: Set<string>, v: number): number {
  let degree = 0;
  for (const edge of edges) {
    if ((edge.a === v || edge.b === v) && selected.has(edge.key)) degree += 1;
  }
  return degree;
}

/** Deterministic farthest-point sampling over a pool, optionally seeded with points. */
function spreadPick<T>(
  pool: T[],
  count: number,
  coord: (item: T) => Point,
  seeds: Point[],
  rng: Rng,
  randomFirst = false,
): T[] {
  const remaining = [...pool];
  const chosen: T[] = [];
  const centers = [...seeds];
  while (chosen.length < count && remaining.length > 0) {
    let chosenIndex = 0;
    if (centers.length === 0) {
      chosenIndex = randomFirst ? rng.int(remaining.length) : 0;
    } else {
      let bestScore = Number.NEGATIVE_INFINITY;
      let ties: number[] = [];
      for (let i = 0; i < remaining.length; i += 1) {
        const candidate = coord(remaining[i] as T);
        let minDistance = Number.POSITIVE_INFINITY;
        for (const center of centers) {
          minDistance = Math.min(minDistance, manhattan(candidate, center));
        }
        if (minDistance > bestScore) {
          bestScore = minDistance;
          ties = [i];
        } else if (minDistance === bestScore) {
          ties.push(i);
        }
      }
      chosenIndex = rng.pick(ties);
    }
    const [picked] = remaining.splice(chosenIndex, 1);
    if (picked === undefined) break;
    chosen.push(picked);
    centers.push(coord(picked));
  }
  return chosen;
}

function buildCoarseGraph(spec: LevelGeneratorSpec, rng: Rng): CoarseGraph | null {
  const lanesX = buildLanes(spec.width);
  const lanesY = buildLanes(spec.height);
  const nx = lanesX.length;
  const ny = lanesY.length;
  if (nx < 4 || ny < 4) return null;

  const edges: CoarseEdge[] = [];
  for (let iy = 0; iy < ny; iy += 1) {
    for (let ix = 0; ix < nx; ix += 1) {
      const a = nodeId(nx, ix, iy);
      if (ix + 1 < nx) {
        const b = nodeId(nx, ix + 1, iy);
        edges.push({ a, b, key: edgeKey(a, b) });
      }
      if (iy + 1 < ny) {
        const b = nodeId(nx, ix, iy + 1);
        edges.push({ a, b, key: edgeKey(a, b) });
      }
    }
  }

  const parent = Array.from({ length: nx * ny }, (_, index) => index);
  const find = (v: number): number => {
    if (parent[v] !== v) parent[v] = find(parent[v] as number);
    return parent[v] as number;
  };
  const selected = new Set<string>();
  for (const edge of rng.shuffle(edges)) {
    const rootA = find(edge.a);
    const rootB = find(edge.b);
    if (rootA === rootB) continue;
    parent[rootA] = rootB;
    selected.add(edge.key);
  }

  const midXLeft = Math.floor((nx - 1) / 2);
  const midXRight = Math.ceil((nx - 1) / 2);
  const midYLeft = Math.floor((ny - 1) / 2);
  const midYRight = Math.ceil((ny - 1) / 2);
  const exitNodeIds = new Set<number>([
    nodeId(nx, midXRight, 0),
    nodeId(nx, midXLeft, ny - 1),
    nodeId(nx, 0, midYRight),
    nodeId(nx, nx - 1, midYLeft),
  ]);
  const exitGates: Point[] = [
    { x: lanesX[midXRight] as number, y: 0 },
    { x: lanesX[midXLeft] as number, y: spec.height - 1 },
    { x: 0, y: lanesY[midYRight] as number },
    { x: spec.width - 1, y: lanesY[midYLeft] as number },
  ];

  const treasureTarget = Math.max(4, Math.min(6, spec.treasureSpotCount ?? DEFAULT_TREASURE_SPOTS));
  const leaves: number[] = [];
  for (let v = 0; v < nx * ny; v += 1) {
    if (degreeOf(edges, selected, v) === 1 && !exitNodeIds.has(v)) leaves.push(v);
  }
  if (leaves.length < treasureTarget + 1) return null;

  const landmarkList = spreadPick(
    leaves,
    treasureTarget + 1,
    (v) => nodePoint({ lanesX, lanesY, nx }, v),
    [],
    rng,
    true,
  );
  const landmarks = new Set(landmarkList);
  const extraRatio = Math.max(0, Math.min(1, spec.extraLoopRatio ?? DEFAULT_EXTRA_LOOP_RATIO));

  // Tree leaves are spread-out landmarks, never permanent dead ends.
  const loopPool = rng.shuffle(edges.filter((edge) => !selected.has(edge.key)));
  const extraCount = Math.round(loopPool.length * extraRatio);
  for (const edge of loopPool.slice(0, extraCount)) selected.add(edge.key);
  connectDetours(nx * ny, edges, selected, rng);

  return { lanesX, lanesY, nx, ny, edges, selected, exitNodeIds, exitGates, landmarks };
}

function carveMaze(spec: LevelGeneratorSpec, graph: CoarseGraph): string[] | null {
  const cells = Array.from({ length: spec.height }, () =>
    Array.from({ length: spec.width }, () => "#"),
  );
  const carve = (x: number, y: number): void => {
    if (x < 0 || x >= spec.width || y < 0 || y >= spec.height) return;
    const row = cells[y];
    if (row) row[x] = ".";
  };
  const carveLine = (a: Point, b: Point): void => {
    if (a.x === b.x) {
      for (let y = Math.min(a.y, b.y); y <= Math.max(a.y, b.y); y += 1) carve(a.x, y);
    } else {
      for (let x = Math.min(a.x, b.x); x <= Math.max(a.x, b.x); x += 1) carve(x, a.y);
    }
  };
  for (const key of graph.selected) {
    const [aText, bText] = key.split("-");
    const a = Number(aText);
    const b = Number(bText);
    carveLine(nodePoint(graph, a), nodePoint(graph, b));
  }

  // Open the four boundary gates and connect them straight to their lane nodes.
  const { nx, ny, lanesX, lanesY, exitGates } = graph;
  const midXRight = Math.ceil((nx - 1) / 2);
  const midXLeft = Math.floor((nx - 1) / 2);
  const midYRight = Math.ceil((ny - 1) / 2);
  const midYLeft = Math.floor((ny - 1) / 2);
  carveLine({ x: lanesX[midXRight] as number, y: 0 }, { x: lanesX[midXRight] as number, y: lanesY[0] as number });
  carveLine(
    { x: lanesX[midXLeft] as number, y: lanesY[ny - 1] as number },
    { x: lanesX[midXLeft] as number, y: spec.height - 1 },
  );
  carveLine({ x: 0, y: lanesY[midYRight] as number }, { x: lanesX[0] as number, y: lanesY[midYRight] as number });
  carveLine(
    { x: lanesX[nx - 1] as number, y: lanesY[midYLeft] as number },
    { x: spec.width - 1, y: lanesY[midYLeft] as number },
  );
  for (const gate of exitGates) carve(gate.x, gate.y);
  return cells.map((row) => row.join(""));
}

function collectFloor(grid: string[]): Point[] {
  const result: Point[] = [];
  for (let y = 0; y < grid.length; y += 1) {
    const row = grid[y] ?? "";
    for (let x = 0; x < row.length; x += 1) {
      if (row[x] === ".") result.push({ x, y });
    }
  }
  return result;
}

function pickStartPoint(spec: LevelGeneratorSpec, graph: CoarseGraph): Point {
  const target = { x: (spec.width - 1) / 2, y: (spec.height - 1) * 0.8 };
  const candidates: number[] = [];
  for (let v = 0; v < graph.nx * graph.ny; v += 1) {
    if (graph.exitNodeIds.has(v) || graph.landmarks.has(v)) continue;
    if (degreeOf(graph.edges, graph.selected, v) < 2) continue;
    candidates.push(v);
  }
  const allNodes = Array.from({ length: graph.nx * graph.ny }, (_, index) => index);
  const pool =
    candidates.length > 0
      ? candidates
      : allNodes.filter((v) => !graph.exitNodeIds.has(v) && !graph.landmarks.has(v));
  if (pool.length === 0) return nodePoint(graph, 0);
  let bestDistance = Number.POSITIVE_INFINITY;
  let ties: number[] = [];
  for (const v of pool) {
    const d = manhattan(nodePoint(graph, v), target);
    if (d < bestDistance) {
      bestDistance = d;
      ties = [v];
    } else if (d === bestDistance) {
      ties.push(v);
    }
  }
  return { ...nodePoint(graph, ties[0] as number) };
}

function generateAttempt(spec: LevelGeneratorSpec, rng: Rng): LevelDefinition | null {
  const graph = buildCoarseGraph(spec, rng);
  if (!graph) {
    lastRejectStage = "coarse graph";
    return null;
  }
  const grid = carveMaze(spec, graph);
  if (!grid) return null;
  const start = pickStartPoint(spec, graph);
  if (!isFloor(grid, start)) return null;
  const floorPoints = collectFloor(grid);
  const startDistances = bfsDistances(grid, start, (point) => isFloor(grid, point));
  const distancesFromStart = floorPoints
    .map((point) => distanceFromMap(startDistances, point))
    .filter((distance) => distance >= 0);
  const maxDistance = Math.max(0, ...distancesFromStart);
  const minSafeDistance = spec.baseParams.detectRange + BASE_FOOTSTEP_RADIUS + 2;

  const nodePointFor = (v: number): Point => nodePoint(graph, v);
  const nodeDistFromStart = (v: number): number => distanceFromMap(startDistances, nodePointFor(v));

  const altarCandidates: number[] = [];
  for (let v = 0; v < graph.nx * graph.ny; v += 1) {
    if (graph.exitNodeIds.has(v) || graph.landmarks.has(v)) continue;
    if (pointKey(nodePointFor(v)) === pointKey(start)) continue;
    if (degreeOf(graph.edges, graph.selected, v) < 2) continue;
    if (nodeDistFromStart(v) < minSafeDistance) continue;
    altarCandidates.push(v);
  }
  if (altarCandidates.length < 4) {
    lastRejectStage = `altar candidates (${altarCandidates.length})`;
    return null;
  }
  const altarNodes: number[] = [];
  const remainingAltarCandidates = [...altarCandidates];
  for (let step = 0; step < 4; step += 1) {
    const seedPoints: Point[] = [start, ...altarNodes.map(nodePointFor)];
    const scored = remainingAltarCandidates
      .map((v) => {
        const point = nodePointFor(v);
        let minDistance = Number.POSITIVE_INFINITY;
        for (const seed of seedPoints) minDistance = Math.min(minDistance, manhattan(point, seed));
        return { v, score: minDistance };
      })
      .sort((a, b) => b.score - a.score || a.v - b.v);
    let picked = -1;
    for (const { v } of scored) {
      const tentative = [...altarNodes, v].map(nodePointFor);
      if (hasRoutesAroundAltars(grid, start, tentative)) {
        picked = v;
        break;
      }
    }
    if (picked < 0) {
      lastRejectStage = "altar connectivity";
      return null;
    }
    altarNodes.push(picked);
    remainingAltarCandidates.splice(remainingAltarCandidates.indexOf(picked), 1);
  }
  const altars = altarNodes.map(nodePointFor);

  const landmarks = [...graph.landmarks];
  if (landmarks.length < 2) {
    lastRejectStage = `landmarks (${landmarks.length})`;
    return null;
  }
  let gem3Node = landmarks[0] as number;
  let gem3Distance = -1;
  for (const v of landmarks) {
    const d = nodeDistFromStart(v);
    if (d > gem3Distance) {
      gem3Distance = d;
      gem3Node = v;
    }
  }
  const gem3Point = nodePointFor(gem3Node);
  const treasureCandidates = landmarks.filter((v) => v !== gem3Node);
  const treasureTarget = Math.max(4, Math.min(6, spec.treasureSpotCount ?? DEFAULT_TREASURE_SPOTS));
  const treasureNodes = spreadPick(
    treasureCandidates,
    treasureTarget,
    (v) => nodePointFor(v),
    [start, gem3Point],
    rng,
  );
  if (treasureNodes.length < treasureTarget) {
    lastRejectStage = `treasure nodes (${treasureNodes.length}/${treasureTarget})`;
    return null;
  }
  const treasureSpots = treasureNodes.map(nodePointFor);

  const reserved = new Set<string>([
    pointKey(start),
    ...altars.map(pointKey),
    ...treasureSpots.map(pointKey),
    pointKey(gem3Point),
    ...graph.exitGates.map(pointKey),
  ]);
  const floorPool = floorPoints.filter((point) => !reserved.has(pointKey(point)));
  const distanceSeeds: Point[] = [start, ...altars, ...treasureSpots, gem3Point, ...graph.exitGates];
  const farThreshold = maxDistance * 0.45;
  const nearThreshold = maxDistance * 0.2;

  const farPool = floorPool.filter((point) => distanceFromMap(startDistances, point) >= farThreshold);
  const gem2Candidates = farPool.length >= 3 ? farPool : floorPool;
  const gem2Points = spreadPick(gem2Candidates, 3, (point) => point, distanceSeeds, rng);
  if (gem2Points.length < 3) {
    lastRejectStage = "gem2";
    return null;
  }
  for (const point of gem2Points) reserved.add(pointKey(point));
  distanceSeeds.push(...gem2Points);

  const gem1Pool = floorPool.filter(
    (point) =>
      !reserved.has(pointKey(point)) &&
      distanceFromMap(startDistances, point) >= nearThreshold,
  );
  const gem1Candidates = gem1Pool.length >= 4 ? gem1Pool : floorPool.filter((point) => !reserved.has(pointKey(point)));
  const gem1Points = spreadPick(gem1Candidates, 4, (point) => point, distanceSeeds, rng);
  if (gem1Points.length < 4) {
    lastRejectStage = "gem1";
    return null;
  }
  for (const point of gem1Points) reserved.add(pointKey(point));
  distanceSeeds.push(...gem1Points);

  const itemTarget = Math.max(8, spec.itemCandidateCount ?? DEFAULT_ITEM_CANDIDATES);
  const itemPool = floorPoints.filter((point) => !reserved.has(pointKey(point)));
  if (itemPool.length < itemTarget) {
    lastRejectStage = `item pool (${itemPool.length}/${itemTarget})`;
    return null;
  }
  let nearest = itemPool[0] as Point;
  let nearestDistance = Number.POSITIVE_INFINITY;
  for (const point of itemPool) {
    const d = distanceFromMap(startDistances, point);
    if (d >= 0 && d < nearestDistance) {
      nearestDistance = d;
      nearest = point;
    }
  }
  const itemRest = itemPool.filter((point) => pointKey(point) !== pointKey(nearest));
  const moreItems = spreadPick(
    itemRest,
    itemTarget - 1,
    (point) => point,
    [...distanceSeeds, nearest],
    rng,
  );
  const itemCandidates = [nearest, ...moreItems];
  if (itemCandidates.length < 8) {
    lastRejectStage = `item candidates (${itemCandidates.length})`;
    return null;
  }

  const protectedFloorKeys = new Set<string>([
    pointKey(start),
    ...altars.map(pointKey),
    ...graph.exitGates.map(pointKey),
  ]);
  const hiddenWallPool: Point[] = [];
  for (let y = 1; y < spec.height - 1; y += 1) {
    for (let x = 1; x < spec.width - 1; x += 1) {
      if (!inBounds(grid, { x, y })) continue;
      const point = { x, y };
      if (grid[y]?.[x] !== "#") continue;
      let facesFloor = false;
      let facesProtected = false;
      for (const direction of ALL_DIRECTIONS) {
        const adjacent = neighbor(point, direction);
        if (!inBounds(grid, adjacent) || !isFloor(grid, adjacent)) continue;
        facesFloor = true;
        if (protectedFloorKeys.has(pointKey(adjacent))) facesProtected = true;
      }
      if (facesFloor && !facesProtected) hiddenWallPool.push(point);
    }
  }
  const hiddenTarget = Math.max(
    4,
    Math.min(8, spec.hiddenWallCandidateCount ?? DEFAULT_HIDDEN_WALL_CANDIDATES),
  );
  if (hiddenWallPool.length < 4) {
    lastRejectStage = `hidden wall pool (${hiddenWallPool.length})`;
    return null;
  }
  const hiddenWallCandidates = spreadPick(
    hiddenWallPool,
    Math.min(hiddenTarget, hiddenWallPool.length),
    (point) => point,
    [...distanceSeeds, ...itemCandidates],
    rng,
  );
  if (hiddenWallCandidates.length < 4) {
    lastRejectStage = "hidden wall candidates";
    return null;
  }

  // Only carve optional spurs after all required pickups are on the loop network.
  // The wall pool excludes tiles touching a gate, spawn or respawn point.
  const rewardSpots: Point[] = [];
  const rewardLimit = spec.rewardAlcoves ?? 0;
  if (rewardLimit > 0) {
    const avoid = [...hiddenWallCandidates, ...itemCandidates, start, ...altars];
    for (const p of rng.shuffle(hiddenWallPool)) {
      if (avoid.some((other) => manhattan(p, other) < 3)) continue;
      if (rewardSpots.some((other) => manhattan(p, other) < 8)) continue;
      const exits = ALL_DIRECTIONS.filter((dir) => isFloor(grid, neighbor(p, dir)));
      if (exits.length !== 1) continue;
      const row = grid[p.y];
      grid[p.y] = row.slice(0, p.x) + "." + row.slice(p.x + 1);
      rewardSpots.push(p);
      if (rewardSpots.length === rewardLimit) break;
    }
  }

  const gemSpawns: GemSpawn[] = [
    ...gem1Points.map((point) => ({ ...point, grade: 0 as const })),
    ...gem2Points.map((point) => ({ ...point, grade: 1 as const })),
    { ...gem3Point, grade: 2 as const },
  ];

  const level: LevelDefinition = {
    id: spec.id,
    levelNumber: spec.levelNumber,
    theme: spec.theme,
    nameKey: spec.nameKey,
    grid,
    start,
    altars,
    treasureSpots,
    hiddenWallCandidates,
    gemSpawns,
    itemCandidates,
    rewardSpots,
    exitGates: graph.exitGates.map((point) => ({ ...point })),
    baseParams: { ...spec.baseParams },
  };
  const validation = validateLevel(level);
  if (!validation.ok) {
    lastRejectStage = `validation: ${validation.errors.join("; ")}`;
    return null;
  }
  return level;
}

/**
 * Builds a deterministic, loopy "temple lanes" maze.
 *
 * Start with a randomized Kruskal tree, then add loops and detours
 * before placing collectibles. Only gates and reward alcoves end a lane.
 */
export function generateLevel(spec: LevelGeneratorSpec): LevelDefinition {
  if (spec.width < 15 || spec.height < 15) {
    throw new Error("generateLevel requires width and height of at least 15");
  }
  for (let attempt = 0; attempt < MAX_GENERATION_ATTEMPTS; attempt += 1) {
    const attemptSeed = (spec.seed + attempt * 0x9e3779b1) >>> 0;
    const rng = new Rng(attemptSeed);
    const level = generateAttempt(spec, rng);
    if (level) return level;
  }
  throw new Error(
    `Unable to generate a valid level for seed ${spec.seed} (${spec.width}x${spec.height}): ${lastRejectStage}`,
  );
}
