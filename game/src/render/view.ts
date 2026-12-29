/**
 * Fixed north-up camera and the B-scheme visibility authority used by 3D play.
 *
 * World X maps to tiles X, world Z maps to tiles Y and the camera always keeps
 * north at the top of the screen. A guard is targetable only when its projected
 * body point is inside the frustum and the tile-centre segment from the player
 * is not blocked by walls. Visual wall cutaways never change `visible()`.
 */
import { PerspectiveCamera, Vector3 } from "three";
import { TILE_SIZE_METERS as UNIT } from "../core/config";
import { DIRECTION_DELTA, isFloor } from "../core/grid";
import type { Direction, Point } from "../core/types";
import type { GameEngine, GuardianRuntime } from "../core/engine";

export const VIEW = {
  height: 14,
  setback: 10,
  fov: 40,
  followSeconds: 0.17,
  wallHeight: 2.6,
  maxDpr: 1.6,
  challengeAspect: 16 / 9,
  snapAfterTiles: 3,
};

export function position(actor: { tile: Point; moveDir: Direction | null; stepAcc: number }): Point {
  const d = actor.moveDir && DIRECTION_DELTA[actor.moveDir];
  return d ? { x: actor.tile.x + d.x * actor.stepAcc, y: actor.tile.y + d.y * actor.stepAcc } : actor.tile;
}

// Interpolate only completed movement. Never predict a pickup or cross a wall.
export function playerPosition(game: GameEngine): Point {
  const p = game.player;
  const prev = game.previousPlayerPose;
  const end = position(p);
  if (!p.moveDir || game.status !== "playing" || prev.dolls !== p.dolls) return end;
  const start = position(prev);
  const f = game.stepFraction;
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  if (!dx || !dy) return { x: start.x + dx * f, y: start.y + dy * f };
  // A single tick can reach a junction and spend its remainder on the next edge.
  const distance = (Math.abs(dx) + Math.abs(dy)) * f;
  const horizontalFirst = start.y === p.tile.y;
  const first = horizontalFirst ? Math.abs(dx) : Math.abs(dy);
  const along = Math.min(first, distance);
  const after = distance - along;
  return {
    x: start.x + Math.sign(dx) * (horizontalFirst ? along : after),
    y: start.y + Math.sign(dy) * (horizontalFirst ? after : along),
  };
}

// Traverse all grid cells touched by a centre-to-centre segment. A ray
// through a corner must clear both adjoining cells, even on a cutaway wall.
export function clearSight(grid: string[], a: Point, b: Point): boolean {
  if (!isFloor(grid, a) || !isFloor(grid, b)) return false;
  let { x, y } = a;
  const dx = Math.abs(b.x - x),
    dy = Math.abs(b.y - y);
  const sx = Math.sign(b.x - x),
    sy = Math.sign(b.y - y);
  let ix = 0,
    iy = 0;
  while (ix < dx || iy < dy) {
    const cross = (2 * ix + 1) * dy - (2 * iy + 1) * dx;
    if (cross === 0 && (!isFloor(grid, { x: x + sx, y }) || !isFloor(grid, { x, y: y + sy }))) return false;
    if (cross <= 0) {
      x += sx;
      ix++;
    }
    if (cross >= 0) {
      y += sy;
      iy++;
    }
    if (!isFloor(grid, { x, y })) return false;
  }
  return true;
}

/**
 * Owns the single gameplay camera. `follow` integrates the exponentially
 * smoothed target over the frame delta; `visible` is the only place that
 * combines projection with logical line of sight for item/hammer targeting.
 */
export class TempleView {
  readonly camera = new PerspectiveCamera(VIEW.fov, 1, 0.1, 65);
  center = { x: 0, y: 0 };

  resize(aspect: number, training = false) {
    this.camera.fov = training && aspect < 1 ? 58 : VIEW.fov;
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  follow(p: Point, dt: number, snap = false, from = p) {
    const c = this.center;
    if (snap || Math.hypot(c.x - p.x, c.y - p.y) > VIEW.snapAfterTiles) {
      c.x = p.x;
      c.y = p.y;
    } else if (dt > 0) {
      // Integrate a linearly moving target over the frame, keeping the same
      // follow distance even when short and long display frames alternate.
      const t = dt / VIEW.followSeconds;
      const k = -Math.expm1(-t);
      const travel = 1 - k / t;
      c.x += (from.x - c.x) * k + (p.x - from.x) * travel;
      c.y += (from.y - c.y) * k + (p.y - from.y) * travel;
    }
    this.camera.position.set(c.x * UNIT, VIEW.height, c.y * UNIT + VIEW.setback);
    this.camera.lookAt(c.x * UNIT, 0, c.y * UNIT);
    this.camera.updateMatrixWorld();
  }

  project(p: Point, height = 0.95) {
    return new Vector3(p.x * UNIT, height, p.y * UNIT).project(this.camera);
  }

  visible(game: GameEngine, guard: GuardianRuntime): boolean {
    const { x, y, z } = this.project(position(guard));
    return (
      Math.abs(x) <= 1 &&
      Math.abs(y) <= 1 &&
      Math.abs(z) <= 1 &&
      clearSight(game.level.grid, game.player.tile, guard.tile)
    );
  }
}
