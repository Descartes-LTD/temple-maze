import type { Direction, Point } from "./types";

export const DIRECTION_DELTA: Record<Direction, Point> = {
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
};

export const ALL_DIRECTIONS: readonly Direction[] = ["up", "left", "down", "right"];

export const OPPOSITE_DIRECTION: Record<Direction, Direction> = {
  up: "down",
  down: "up",
  left: "right",
  right: "left",
};

export function pointKey(point: Point): string {
  return `${point.x},${point.y}`;
}

export function pointsEqual(a: Point, b: Point): boolean {
  return a.x === b.x && a.y === b.y;
}

export function manhattan(a: Point, b: Point): number {
  return Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
}

export function addPoint(a: Point, b: Point): Point {
  return { x: a.x + b.x, y: a.y + b.y };
}

export function neighbor(point: Point, direction: Direction): Point {
  const delta = DIRECTION_DELTA[direction];
  return { x: point.x + delta.x, y: point.y + delta.y };
}

export function inBounds(grid: string[], point: Point): boolean {
  return point.y >= 0 && point.y < grid.length && point.x >= 0 && point.x < (grid[point.y]?.length ?? 0);
}

export function tileAt(grid: string[], point: Point): string | undefined {
  if (!inBounds(grid, point)) return undefined;
  return grid[point.y]?.[point.x];
}

export function isFloor(grid: string[], point: Point): boolean {
  return tileAt(grid, point) === ".";
}

export type Passable = (point: Point) => boolean;

/**
 * BFS shortest path distance in tile steps. Unreachable tiles stay -1.
 * The caller decides passability (floor, altars, smoke, etc.).
 */
export function bfsDistances(grid: string[], start: Point, passable: Passable): number[][] {
  const height = grid.length;
  const width = grid[0]?.length ?? 0;
  const dist: number[][] = Array.from({ length: height }, () => Array.from({ length: width }, () => -1));
  if (!inBounds(grid, start) || !passable(start)) return dist;

  dist[start.y]![start.x] = 0;
  const queue: Point[] = [{ x: start.x, y: start.y }];
  let head = 0;
  while (head < queue.length) {
    const current = queue[head] as Point;
    head += 1;
    const nextDistance = (dist[current.y]?.[current.x] ?? -1) + 1;
    for (const direction of ALL_DIRECTIONS) {
      const next = neighbor(current, direction);
      if (!inBounds(grid, next) || !passable(next)) continue;
      if ((dist[next.y]?.[next.x] ?? -1) !== -1) continue;
      dist[next.y]![next.x] = nextDistance;
      queue.push(next);
    }
  }
  return dist;
}

export function distanceFromMap(dist: number[][], point: Point): number {
  return dist[point.y]?.[point.x] ?? -1;
}
