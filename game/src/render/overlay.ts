/**
 * 2D overlay drawn above the WebGL canvas: persistent minimap, edge arrows and
 * per-guard markers. It consumes the same `TempleView` projection as the scene
 * and shares Preferences (motion and colour-blind symbols) with the HUD.
 */
import { guardSymbols, type Preferences } from "./preferences";
import { worldFor, styles } from "./procedural/themes";
import { GUARDIAN_CONFIG, TILE_SIZE_METERS } from "../core/config";
import type { GameEngine, GuardianRuntime } from "../core/engine";
import type { Point } from "../core/types";
import { guardEyes, guardMask } from "./ui";
import { playerPosition, position, TempleView } from "./view";

const point = (key: string) => {
  const [x, y] = key.split(",").map(Number);
  return { x, y };
};

/** Keeps the expensive map base cached until collectible counts change. */
export class Overlay {
  private map: CanvasRenderingContext2D;
  private hud: CanvasRenderingContext2D;
  private base = document.createElement("canvas");
  private mask = new Path2D(guardMask);
  private eyes = new Path2D(guardEyes);
  private game?: GameEngine;
  private coinCount = -1;
  constructor(minimap: HTMLCanvasElement, overlay: HTMLCanvasElement) {
    this.map = minimap.getContext("2d")!;
    this.hud = overlay.getContext("2d")!;
    this.base.width = this.base.height = minimap.width = minimap.height = 430;
  }

  draw(
    game: GameEngine,
    view: TempleView,
    target: GuardianRuntime | null,
    expanded: boolean,
    preferences: Preferences,
  ) {
    const ctx = this.hud;
    const { width: w, height: h } = ctx.canvas;
    ctx.clearRect(0, 0, w, h);
    const pulse = preferences.motion ? 0.55 : (1 + Math.sin(game.elapsedSeconds * 5)) / 2;
    const mark = (p: Point, color: string, label: string, edge: boolean, ring = false) => {
      const ndc = view.project(p, 1);
      // Perspective projection flips a point behind the camera. Use the
      // north-up map bearing offscreen, and leave space for the HUD.
      const off = Math.abs(ndc.x) > 1 || Math.abs(ndc.y) > 1 || Math.abs(ndc.z) > 1;
      if (off && !edge) return;
      const dx = off ? p.x - view.center.x : (ndc.x * w) / 2,
        dy = off ? p.y - view.center.y : (-ndc.y * h) / 2;
      const insetY = Math.min(h * 0.3, dy > 0 ? 146 : 185);
      const f = off ? Math.max(Math.abs(dx) / (w / 2 - 40), Math.abs(dy) / (h / 2 - insetY), 0.0001) : 1;
      ctx.save();
      ctx.translate(w / 2 + dx / f, h / 2 + dy / f);
      ctx.fillStyle = color;
      ctx.strokeStyle = color;
      ctx.lineWidth = 2.5;
      ctx.shadowColor = "#01080d";
      ctx.shadowBlur = 4;
      if (off) {
        ctx.save();
        ctx.rotate(Math.atan2(dy, dx));
        ctx.beginPath();
        ctx.moveTo(13, 0);
        ctx.lineTo(-9, -9);
        ctx.lineTo(-5, 0);
        ctx.lineTo(-9, 9);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      } else if (ring) {
        const r = Math.max(16, h * 0.06) + pulse * 3;
        for (let i = 0; i < 4; i++) {
          ctx.rotate(Math.PI / 2);
          ctx.beginPath();
          ctx.arc(0, 0, r, 0.32, 1.25);
          ctx.stroke();
        }
      }
      if (label && (!off || label.endsWith("m"))) {
        const y = off ? (dy > 0 ? -17 : 24) : -Math.max(24, h * 0.085);
        ctx.font = "bold 17px system-ui";
        ctx.textAlign = "center";
        ctx.lineWidth = 4;
        ctx.strokeStyle = "#07151b";
        ctx.strokeText(label, 0, y);
        ctx.fillText(label, 0, y);
      }
      ctx.restore();
    };

    const grid = game.level.grid,
      map = this.map,
      side = grid.length,
      cell = 430 / side,
      markerSize = expanded ? Math.min(cell, 20) : 18;
    // Coins only disappear during a run. Cache the hundreds of stationary
    // markers with the corridors, including on same-level restarts.
    if (this.game !== game || this.coinCount !== game.coins.size) {
      this.game = game;
      this.coinCount = game.coins.size;
      const base = this.base.getContext("2d")!;
      const world = worldFor(game.level.theme);
      base.fillStyle = world ? "#0c1927" : "#08171e";
      base.fillRect(0, 0, 430, 430);
      base.fillStyle = world ? styles[world].map : "#466366";
      grid.forEach((row, y) =>
        [...row].forEach((v, x) => {
          if (v === ".") base.fillRect(x * cell, y * cell, cell + 0.55, cell + 0.55);
        }),
      );
      base.fillStyle = "#ffda56";
      for (const key of game.coins) {
        const { x, y } = point(key);
        base.beginPath();
        base.arc((x + 0.5) * cell, (y + 0.5) * cell, cell * 0.3, 0, 2 * Math.PI);
        base.fill();
      }
    }
    map.clearRect(0, 0, 430, 430);
    map.drawImage(this.base, 0, 0);
    const dot = (p: Point, color: string, size: number, diamond = false) => {
      map.save();
      map.translate((p.x + 0.5) * cell, (p.y + 0.5) * cell);
      map.fillStyle = color;
      map.strokeStyle = "#061316";
      map.lineWidth = 2;
      map.beginPath();
      if (diamond) {
        map.rotate(Math.PI / 4);
        map.rect(-size, -size, size * 2, size * 2);
      } else map.arc(0, 0, size, 0, Math.PI * 2);
      map.fill();
      map.stroke();
      map.restore();
    };
    const ring = (p: Point, color: string, radius: number, width: number) => {
      map.strokeStyle = color;
      map.lineWidth = width;
      map.beginPath();
      map.arc((p.x + 0.5) * cell, (p.y + 0.5) * cell, radius, 0, 2 * Math.PI);
      map.stroke();
    };
    map.save();
    map.globalAlpha = 0.6;
    for (const guard of game.guardians) ring(guard.home, GUARDIAN_CONFIG[guard.id].color, cell * 0.4, 2);
    map.restore();
    for (const [key, stand] of game.itemStands) {
      const { x, y } = point(key);
      if (stand.reward) {
        map.fillStyle = "#ffb13c";
        map.fillRect(x * cell, y * cell, cell, cell);
      }
      map.fillStyle = stand.reward ? "#382411" : "#c4d9d5";
      map.fillRect((x + 0.2) * cell, (y + 0.2) * cell, cell * 0.6, cell * 0.6);
    }
    const last = game.coins.size + game.gems.size === 1;
    const highlight = (p: Point, color: string) =>
      ring(p, color, (last ? 14 : 9) + pulse * (last ? 10 : 5), last ? 4 : 2);
    if (game.coins.size <= 10) {
      for (const key of game.coins) {
        const p = point(key);
        highlight(p, "#ffda56");
        dot(p, "#ffda56", 6 + pulse * 2);
      }
    }
    for (const [key, grade] of game.gems) {
      const p = point(key);
      const color = ["#44ffe1", "#77baff", "#ff89ec"][grade];
      if (game.gems.size <= 3) highlight(p, color);
      dot(p, color, markerSize * 0.5 + grade * 0.6, true);
    }
    for (const guard of game.guardians) {
      const color = GUARDIAN_CONFIG[guard.id].color;
      if (guard.condition === "respawn") {
        map.save();
        map.setLineDash([4, 3]);
        ring(guard.home, color, markerSize * 0.65 + pulse * 3, 3);
        map.restore();
        continue;
      }
      const p = position(guard);
      const chase = game.finalFrenzy || guard.behavior === "hunt";
      const alert = guard.behavior === "alert";
      const size = expanded ? Math.min(34, Math.max(16, cell * 1.35)) : 28;
      if (guard.condition === "normal" && (chase || alert)) ring(p, "#ff514c", size * 0.68 + pulse * 4, 3);
      map.save();
      map.translate((p.x + 0.5) * cell, (p.y + 0.5) * cell);
      map.scale(size / 24, size / 24);
      map.translate(-12, -12);
      map.lineJoin = "round";
      map.lineWidth = 4;
      map.strokeStyle = "#061316";
      map.stroke(this.mask);
      map.fillStyle = color;
      map.fill(this.mask);
      map.fillStyle = "#061316";
      if (preferences.symbols) {
        map.font = "bold 13px system-ui";
        map.textAlign = "center";
        map.fillText(guardSymbols[guard.id], 12, 16);
      } else map.fill(this.eyes);
      if (guard.condition !== "normal") {
        map.beginPath();
        map.moveTo(3, 21);
        map.lineTo(21, 3);
        map.stroke();
        map.strokeStyle = "#fff";
        map.lineWidth = 2;
        map.stroke();
      }
      map.restore();
      const label =
        guard.condition !== "normal"
          ? { chaos: "✦", petrify: "◆", phase: "◌", trap: "×" }[guard.condition]
          : alert
            ? "?"
            : chase
              ? "!"
              : "";
      mark(
        p,
        target === guard ? "#ffe88b" : color,
        preferences.symbols ? guardSymbols[guard.id] + label : label,
        chase,
        target === guard,
      );
    }
    const guide = game.exitGate ?? (game.keyHeld ? game.hiddenWallTile : null);
    if (guide) {
      const distance = Math.round(
        Math.hypot(game.player.tile.x - guide.x, game.player.tile.y - guide.y) * TILE_SIZE_METERS,
      );
      if (worldFor(game.level.theme) && game.exitGate) ring(guide, "#ff9753", 17 + 5 * pulse, 3);
      dot(guide, "#ffdf6d", 10 + 4 * pulse, true);
      mark(guide, "#ffe782", distance + " m", true, true);
    }
    const hero = playerPosition(game);
    map.save();
    map.translate((hero.x + 0.5) * cell, (hero.y + 0.5) * cell);
    map.scale(markerSize / 16, markerSize / 16);
    map.rotate(
      { up: 0, right: Math.PI / 2, down: Math.PI, left: -Math.PI / 2 }[
        game.player.moveDir ?? game.player.lastDir
      ],
    );
    map.fillStyle = "#ffffff";
    map.strokeStyle = "#061316";
    map.lineWidth = 3;
    map.beginPath();
    map.moveTo(0, -17);
    map.lineTo(13, 13);
    map.lineTo(0, 8);
    map.lineTo(-13, 13);
    map.closePath();
    map.fill();
    map.stroke();
    map.restore();
  }
}
