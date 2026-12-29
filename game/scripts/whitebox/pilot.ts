import { GameEngine } from "../../src/core/engine";
import { ALL_DIRECTIONS, isFloor, neighbor, pointKey } from "../../src/core/grid";
import { Rng } from "../../src/core/rng";
import type { Point, Direction, RunOptions, ItemType, LevelDefinition } from "../../src/core/types";
import { TempleView, position } from "../../src/render/view";

// Each recorded symbol is an input, never a position or a game-state patch.
const directions: Record<string, Direction> = { U: "up", L: "left", D: "down", R: "right" };
const symbols = "ULDR";
export class Driver {
  view = new TempleView();
  inputs = "";
  casts: ItemType[] = [];
  frenzyAt = 0;
  constructor(
    readonly game: GameEngine,
    private checkStep?: (game: GameEngine) => void,
  ) {
    this.view.resize(16 / 9);
    this.view.follow(game.player.tile, 0, true);
  }
  visible = (_: Point, h: GameEngine["guardians"][number]) => this.view.visible(this.game, h);
  private frames(n: number) {
    const g = this.game;
    g.tick(n / 60, () => {
      this.checkStep?.(g);
      this.view.follow(position(g.player), 1 / 60);
    });
    if (g.finalFrenzy && !this.frenzyAt) this.frenzyAt = g.logicStep;
  }
  input(c: string) {
    const g = this.game;
    const dir = directions[c];
    if (g.result) return false;
    if (dir) {
      g.pressDirection(dir);
      this.frames(17);
      g.releaseDirection(dir);
      while (g.player.moveDir && !g.result) this.frames(1);
    } else if (c === "E") {
      if (!g.useHammer()) return false;
      this.frames(21);
    } else {
      const slot = Number(c) - 1;
      const item = g.inventory[slot];
      if (!item || !g.useItem(slot, this.visible)) return false;
      this.casts.push(item.type);
    }
    this.inputs += c;
    return true;
  }
}

type Edge = { to: number; dir: string };
class Network {
  adj: Edge[][];
  distances: Int16Array[];
  n: number;
  wall: Edge[] = [];
  constructor(level: LevelDefinition, hidden: Point | null) {
    this.n = level.grid.length;
    const size = this.n * this.n;
    this.adj = Array.from({ length: size }, () => []);
    const q = new Int16Array(size);
    for (let i = 0; i < size; i++) {
      const p = { x: i % this.n, y: Math.floor(i / this.n) };
      if (!isFloor(level.grid, p)) continue;
      for (const [k, d] of ALL_DIRECTIONS.entries()) {
        const next = neighbor(p, d);
        if (isFloor(level.grid, next)) this.adj[i].push({ to: this.id(next), dir: symbols[k] });
        if (hidden && this.id(hidden) === this.id(next)) this.wall.push({ to: i, dir: symbols[k] });
      }
    }
    this.distances = this.adj.map((links, start) => {
      if (!links.length) return new Int16Array();
      const dist = new Int16Array(size).fill(3000);
      q[0] = start;
      dist[start] = 0;
      let tail = 1;
      for (let head = 0; head < tail; head++) {
        const at = q[head];
        for (const { to } of this.adj[at])
          if (dist[to] === 3000) {
            dist[to] = dist[at] + 1;
            q[tail++] = to;
          }
      }
      return dist;
    });
  }
  id(p: Point) {
    return p.y * this.n + p.x;
  }
  index(k: string) {
    const i = k.indexOf(",");
    return +k.slice(i + 1) * this.n + +k.slice(0, i);
  }
}

export function play(level: LevelDefinition, options: RunOptions, variant = 0) {
  const g = new GameEngine(level, options);
  const driver = new Driver(g);
  const graph = new Network(level, g.hiddenWallTile);
  const dist = graph.distances;
  const rng = new Rng(12345 + options.seed * 77 + variant);
  const initial = g.remainingCollectibles;
  const seekAt = initial * (0.35 + rng.next() * 0.55);
  let last = -1;
  const recent = new Map<number, number>();
  const cast = (type: ItemType) => {
    const i = g.inventory.findIndex((s) => s.type === type);
    return i >= 0 && driver.input(String(i + 1));
  };
  const keys = Array.from({ length: graph.adj.length }, (_, i) =>
    pointKey({ x: i % graph.n, y: Math.floor(i / graph.n) }),
  );
  const targets = new Set([...g.coins, ...g.gems.keys()].map((k) => graph.index(k)));

  for (let j = 0; !g.result && j < initial * 3 + 140; j++) {
    const a = graph.id(g.player.tile);
    targets.delete(a);
    const guards = g.guardians.filter((h) => h.condition === "normal" || h.condition === "trap");
    const danger = (p: number) => Math.min(...guards.map((h) => dist[p][graph.id(h.tile)]));
    const near = danger(a);
    if (driver.input("E")) continue;
    if (near <= 1 && (cast("petrify") || cast("phase"))) continue;
    if (
      near <= 2 &&
      g.player.invulnerableUntil <= g.elapsedSeconds &&
      !g.smokes.some((s) => dist[a][graph.id(s.tile)] <= 2)
    ) {
      if (!g.traps.length && near === 2 && !g.finalFrenzy) cast("trap");
      else if (!g.traps.length) cast("smoke");
    }
    if ((near <= 4 || g.finalFrenzy) && g.player.speedBuffUntil <= g.elapsedSeconds) cast("speed");
    if (near <= g.detectRange + 4 && g.player.lightFootUntil <= g.elapsedSeconds && !g.finalFrenzy)
      cast("lightFoot");

    let goals: Iterable<number> = targets;
    if (g.exitGate) goals = [graph.id(g.exitGate)];
    else if (!g.relicAcquiredThisRun && !g.relicAlreadyObtained && targets.size <= seekAt) {
      if (g.keyTile) goals = [graph.id(g.keyTile)];
      else if (g.hiddenWallTile) {
        const hit = graph.wall.find((w) => w.to === a);
        if (hit) {
          driver.input(hit.dir);
          continue;
        }
        goals = graph.wall.map((w) => w.to);
      }
    }
    if (!g.killBeforeFrenzy) {
      const reach = g.guardians.filter(
        (h) =>
          h.condition === "chaos" &&
          dist[a][graph.id(h.tile)] * 0.45 < h.conditionEndsAt - g.elapsedSeconds + 0.35,
      );
      if (reach.length) goals = reach.map((h) => graph.id(h.tile));
    }
    let best = Infinity,
      move = "";
    for (const edge of graph.adj[a]) {
      const p = edge.to;
      let d = 3000;
      for (const target of goals) d = Math.min(d, dist[p][target]);
      let risk = 0;
      for (const h of guards) {
        const u = graph.id(h.tile);
        const v = h.moveDir ? graph.id(neighbor(h.tile, h.moveDir)) : u;
        const closing = dist[p][v] <= dist[p][u];
        const range = dist[p][u];
        if (h.condition === "trap" && range > 0) continue;
        if (range === 0 || (p === v && h.moveDir)) risk += 500;
        else if (closing && range < 5 && range < dist[a][u]) risk += [0, 40, 6, 2, 0.8][range];
        else if (closing && range <= 2) risk += 1;
      }
      if (g.elapsedSeconds + 0.45 < g.player.invulnerableUntil) risk = 0;
      const repeat = Math.max(0, 1 - (j - (recent.get(p) ?? -40)) / 20);
      const score =
        d +
        repeat * 1.6 +
        (p === last ? 0.75 : 0) +
        risk +
        rng.next() * 0.9 -
        (g.itemStands.has(keys[p]) ? 0.4 : 0);
      if (score < best) {
        best = score;
        move = edge.dir;
      }
    }
    recent.set(a, j);
    last = a;
    driver.input(move);
  }
  return driver;
}
