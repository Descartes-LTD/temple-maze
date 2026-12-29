import { BASE_FOOTSTEP_RADIUS, ITEM_STAND_COUNT } from "./config";
import { bfsDistances, distanceFromMap, inBounds, isFloor, neighbor, pointKey, ALL_DIRECTIONS } from "./grid";
import type { GemSpawn, LevelDefinition, Point } from "./types";

export interface LevelValidationResult {
  ok: boolean;
  errors: string[];
}

function isPointLike(value: unknown): value is Point {
  if (!value || typeof value !== "object") return false;
  const point = value as Partial<Point>;
  return Number.isInteger(point.x) && Number.isInteger(point.y);
}

/**
 * Validates the structural rules required before any runtime state is
 * generated. It deliberately does not hard-code coin counts: coins are
 * derived from the floor cells minus the reserved special points. The
 * generator and frozen campaign levels both pass through this check.
 */
export function validateLevel(level: LevelDefinition): LevelValidationResult {
  const errors: string[] = [];
  const add = (message: string) => {
    errors.push(message);
  };

  if (!level || typeof level !== "object") {
    return { ok: false, errors: ["level must be an object"] };
  }
  if (typeof level.id !== "string" || level.id.length === 0) add("level.id must be non-empty");
  if (![1, 2, 3, 4, 5].includes(level.levelNumber)) add("level.levelNumber must be 1..5");

  const grid = Array.isArray(level.grid) ? level.grid : [];
  const height = grid.length;
  const width = height > 0 ? grid[0]?.length ?? 0 : 0;
  if (height === 0 || width === 0) {
    add("grid must be non-empty");
    return { ok: false, errors };
  }
  grid.forEach((row, y) => {
    if (typeof row !== "string" || row.length !== width) {
      add(`grid row ${y} must have width ${width}`);
      return;
    }
    for (let x = 0; x < width; x += 1) {
      const ch = row[x];
      if (ch !== "#" && ch !== ".") add(`grid[${y}][${x}] has unsupported character ${String(ch)}`);
    }
  });

  const checkBounds = (label: string, point: unknown): point is Point => {
    if (!isPointLike(point) || !inBounds(grid, point)) {
      add(`${label} is out of bounds`);
      return false;
    }
    return true;
  };

  const floor = (point: Point) => isFloor(grid, point);
  const specialFloor = new Map<string, string>();
  const registerSpecial = (label: string, point: unknown, requireFloor = true): point is Point => {
    if (!checkBounds(label, point)) return false;
    if (requireFloor && !floor(point)) {
      add(`${label} must be on a floor tile`);
      return false;
    }
    const key = pointKey(point);
    const existing = specialFloor.get(key);
    if (existing) {
      add(`${label} overlaps ${existing} at ${key}`);
      return false;
    }
    specialFloor.set(key, label);
    return true;
  };

  checkBounds("start", level.start);
  if (checkBounds("start", level.start) && !floor(level.start)) add("start must be on a floor tile");
  if (isPointLike(level.start) && inBounds(grid, level.start)) specialFloor.set(pointKey(level.start), "start");

  const checkFloorPointList = (
    label: string,
    points: Point[] | undefined,
    min: number,
    max: number,
  ): Point[] => {
    const list = Array.isArray(points) ? points : [];
    if (list.length < min || list.length > max) {
      add(`${label} must contain ${min}${min === max ? "" : `..${max}`} points, got ${list.length}`);
    }
    for (let i = 0; i < list.length; i += 1) {
      registerSpecial(`${label}[${i}]`, list[i]);
    }
    return list;
  };

  const lesson = level.lesson;
  const altars = checkFloorPointList("altars", level.altars, lesson ? 0 : 4, 4);
  const treasureSpots = checkFloorPointList("treasureSpots", level.treasureSpots, lesson ? 0 : 4, lesson ? 1 : 6);
  const gates = lesson?.gate === "none" ? 0 : 1;
  const exitGates = checkFloorPointList("exitGates", level.exitGates, lesson ? gates : 4, lesson ? gates : 6);
  for (let i = 0; i < exitGates.length; i += 1) {
    const gate = exitGates[i];
    if (!checkBounds(`exitGates[${i}]`, gate)) continue;
    if (gate.x !== 0 && gate.x !== width - 1 && gate.y !== 0 && gate.y !== height - 1) {
      add(`exitGates[${i}] must be on the map boundary`);
    }
  }

  const itemCandidates = checkFloorPointList(
    "itemCandidates",
    level.itemCandidates,
    lesson ? 0 : ITEM_STAND_COUNT.normal,
    Number.MAX_SAFE_INTEGER,
  );

  const rewards = checkFloorPointList("rewardSpots", level.rewardSpots, 0, 2);
  for (const p of rewards) {
    if (!isPointLike(p)) continue;
    const exits = ALL_DIRECTIONS.filter((dir) => floor(neighbor(p, dir)));
    if (exits.length !== 1) add(`rewardSpot at ${pointKey(p)} must have one exit`);
  }

  const gemSpawns: GemSpawn[] = Array.isArray(level.gemSpawns) ? level.gemSpawns : [];
  if (lesson) {
    checkFloorPointList("coins", lesson.coins, 0, width * height);
    if ((lesson.gate === "collect") !== (lesson.coins.length + gemSpawns.length > 0))
      add("only collection lessons may contain coins or gems");
  }
  if (!lesson && gemSpawns.length !== 8) add(`gemSpawns must contain 8 gems, got ${gemSpawns.length}`);
  const gradeCounts = [0, 0, 0];
  for (let i = 0; i < gemSpawns.length; i += 1) {
    const gem = gemSpawns[i] as GemSpawn;
    if (!gem || (gem.grade !== 0 && gem.grade !== 1 && gem.grade !== 2)) {
      add(`gemSpawns[${i}] has invalid grade`);
      continue;
    }
    gradeCounts[gem.grade] += 1;
    registerSpecial(`gemSpawns[${i}]`, gem);
  }
  if (!lesson && (gradeCounts[0] !== 4 || gradeCounts[1] !== 3 || gradeCounts[2] !== 1)) {
    add(`gem grades must be 4xI, 3xII, 1xIII, got ${gradeCounts.join("/")}`);
  }

  const altarKeys = new Set(
    altars.filter((p) => isPointLike(p) && inBounds(grid, p)).map((p) => pointKey(p)),
  );
  const startKey = isPointLike(level.start) && inBounds(grid, level.start) ? pointKey(level.start) : null;
  const protectedAdjacentKeys = new Set<string>([
    ...altarKeys,
    ...(startKey ? [startKey] : []),
    ...exitGates.filter((p) => inBounds(grid, p)).map((p) => pointKey(p)),
  ]);
  const hiddenWallCandidates = Array.isArray(level.hiddenWallCandidates)
    ? level.hiddenWallCandidates
    : [];
  if (lesson && hiddenWallCandidates.length !== treasureSpots.length) add("a lesson key needs one hidden wall");
  if (!lesson && (hiddenWallCandidates.length < 4 || hiddenWallCandidates.length > 8)) {
    add(`hiddenWallCandidates must contain 4..8 points, got ${hiddenWallCandidates.length}`);
  }
  const wallCandidates = new Set<string>();
  for (let i = 0; i < hiddenWallCandidates.length; i += 1) {
    const candidate = hiddenWallCandidates[i] as Point;
    if (!checkBounds(`hiddenWallCandidates[${i}]`, candidate)) continue;
    if (grid[candidate.y]?.[candidate.x] !== "#") {
      add(`hiddenWallCandidates[${i}] must be a wall tile`);
      continue;
    }
    const key = pointKey(candidate);
    if (wallCandidates.has(key)) add(`hiddenWallCandidates[${i}] duplicates ${key}`);
    wallCandidates.add(key);

    let facesWalkableFloor = false;
    for (const direction of ALL_DIRECTIONS) {
      const adjacent = neighbor(candidate, direction);
      if (!inBounds(grid, adjacent) || !floor(adjacent)) continue;
      facesWalkableFloor = true;
      if (protectedAdjacentKeys.has(pointKey(adjacent))) {
        add(`hiddenWallCandidates[${i}] must not be adjacent to start/altar/exit gate`);
      }
    }
    if (!facesWalkableFloor) {
      add(`hiddenWallCandidates[${i}] must face a walkable floor tile`);
    }
  }

  const base = level.baseParams;
  if (!base || !Number.isFinite(base.detectRange) || base.detectRange <= 0) add("baseParams.detectRange must be > 0");
  if (!base || !Number.isFinite(base.chaseRange) || base.chaseRange <= 0) add("baseParams.chaseRange must be > 0");
  if (!base || !Number.isFinite(base.guardianSpeed) || base.guardianSpeed <= 0) add("baseParams.guardianSpeed must be > 0");
  if (!base || !Number.isFinite(base.parTimeSeconds) || base.parTimeSeconds <= 0) add("baseParams.parTimeSeconds must be > 0");

  if (!isPointLike(level.start) || !inBounds(grid, level.start) || !floor(level.start)) {
    return { ok: false, errors };
  }

  const coins = getCoinKeys(level);
  if (!lesson && coins.size === 0) add("level must contain at least one coin tile");

  // all floor tiles must be reachable from start
  const reach = bfsDistances(grid, level.start, (point) => floor(point));
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (grid[y]?.[x] === "." && distanceFromMap(reach, { x, y }) < 0) {
        add(`floor tile at ${x},${y} is not reachable from start`);
      }
    }
  }

  // start must be safely away from every altar
  const minimumSafeDistance = (base?.detectRange ?? 0) + BASE_FOOTSTEP_RADIUS + 2;
  for (let i = 0; i < altars.length; i += 1) {
    const altar = altars[i] as Point;
    const distance = distanceFromMap(reach, altar);
    if (!lesson && distance >= 0 && distance < minimumSafeDistance) {
      add(`altars[${i}] is too close to start (${distance} < ${minimumSafeDistance})`);
    }
  }

  return { ok: errors.length === 0, errors };
}

/** All walkable floor tiles that are reserved for a special point (not coins). */
export function getReservedSpecialKeys(level: LevelDefinition): Set<string> {
  const keys = new Set<string>();
  const add = (point: Point | undefined) => {
    if (point) keys.add(pointKey(point));
  };
  add(level.start);
  for (const point of level.altars) add(point);
  for (const point of level.treasureSpots) add(point);
  for (const gem of level.gemSpawns) add(gem);
  for (const point of level.itemCandidates) add(point);
  for (const point of level.rewardSpots ?? []) add(point);
  for (const point of level.exitGates) add(point);
  return keys;
}

/** Coin tiles are all floor tiles minus all reserved special floor tiles. */
export function getCoinKeys(level: LevelDefinition): Set<string> {
  if (level.lesson) return new Set(level.lesson.coins.map(pointKey));
  const reserved = getReservedSpecialKeys(level);
  const coins = new Set<string>();
  for (let y = 0; y < level.grid.length; y += 1) {
    const row = level.grid[y] ?? "";
    for (let x = 0; x < row.length; x += 1) {
      if (row[x] !== ".") continue;
      const key = pointKey({ x, y });
      if (!reserved.has(key)) coins.add(key);
    }
  }
  return coins;
}

/** Mesh, procedural and bundled resource providers. */
export interface AssetManifestEntry {
  id: string;
  kind: "character" | "guardian" | "environment" | "prop" | "vfx" | "ui" | "audio" | "font";
  path: string;
  source: "procedural" | "cc0" | "licensed" | "original";
  license: string;
  version: string;
  hash?: string;
  theme?: string;
  triangles?: number;
  animations?: string[];
}

export interface AssetManifest {
  version: number;
  entries: AssetManifestEntry[];
}

export function validateAssetManifest(manifest: AssetManifest): string[] {
  const errors: string[] = [];
  if (!manifest || !Number.isInteger(manifest.version)) errors.push("manifest.version must be an integer");
  if (!Array.isArray(manifest.entries)) {
    errors.push("manifest.entries must be an array");
    return errors;
  }
  const ids = new Set<string>();
  for (let i = 0; i < manifest.entries.length; i += 1) {
    const entry = manifest.entries[i] as AssetManifestEntry;
    if (!entry?.id) errors.push(`entries[${i}].id is required`);
    else if (ids.has(entry.id)) errors.push(`entries[${i}].id duplicates ${entry.id}`);
    else ids.add(entry.id);
    if (!entry?.kind) errors.push(`entries[${i}].kind is required`);
    if (!entry?.path) errors.push(`entries[${i}].path is required`);
    if (!["procedural", "cc0", "licensed", "original"].includes(entry?.source)) {
      errors.push(`entries[${i}].source is invalid`);
    }
    if (!entry?.license) errors.push(`entries[${i}].license is required`);
    if (!entry?.version) errors.push(`entries[${i}].version is required`);
  }
  return errors;
}
