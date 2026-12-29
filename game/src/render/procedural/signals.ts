import type { GameEngine } from "../../core/engine";
import type { GuardianId, Point } from "../../core/types";
import { position } from "../view";

export type Cue =
  | "coin"
  | "gem"
  | "supply"
  | "key"
  | "relic"
  | "hammer"
  | "cast"
  | "alert"
  | "petrify"
  | "break"
  | "revive"
  | "escape"
  | "doll"
  | "cleared"
  | "failed"
  | "nearKey";
export type Signal = { cue: Cue; at: Point; time: number; guard?: GuardianId };

function snapshot(g: GameEngine) {
  return {
    coins: g.coins.size,
    gems: g.gems.size,
    stands: g.itemStands.size,
    dolls: g.player.dolls,
    key: g.keyHeld,
    relic: g.relicAcquiredThisRun,
    open: g.exitOpen,
    result: g.status,
    nearKey: !!g.keyTile && Math.hypot(g.keyTile.x - g.player.tile.x, g.keyTile.y - g.player.tile.y) <= 3,
    player: position(g.player),
    guards: g.guardians.map((h) => ({ behavior: h.behavior, condition: h.condition, at: position(h) })),
  };
}

// Compare presentation states only. A restored checkpoint starts in silence.
export class Signals {
  private game?: GameEngine;
  private before?: ReturnType<typeof snapshot>;
  poll(game: GameEngine) {
    const old = this.before,
      now = snapshot(game);
    this.before = now;
    const events: Signal[] = [];
    if (!old || this.game !== game) {
      this.game = game;
      return events;
    }
    const emit = (cue: Cue, at = now.player, guard?: GuardianId) =>
      events.push({ cue, at, time: game.elapsedSeconds, guard });
    if (now.coins < old.coins) emit("coin");
    if (now.gems < old.gems) emit("gem");
    if (now.stands < old.stands) emit("supply");
    if (now.nearKey && !old.nearKey && game.keyTile) emit("nearKey", game.keyTile);
    if (now.key && !old.key) emit("key");
    if (now.relic && !old.relic) emit("relic");
    if (now.dolls < old.dolls) emit("doll", old.player);
    if (now.open && !old.open) emit("escape", game.exitGate ?? now.player);
    game.guardians.forEach((h, i) => {
      const a = old.guards[i],
        b = now.guards[i];
      if (b.behavior === "alert" && a.behavior !== "alert") emit("alert", b.at, h.id);
      if (a.condition === b.condition) return;
      if (b.condition === "petrify") emit("petrify", b.at, h.id);
      if (b.condition === "respawn") emit("break", a.at, h.id);
      if (a.condition === "respawn") emit("revive", b.at, h.id);
    });
    if (now.result !== old.result && now.result !== "playing") emit(now.result);
    return events;
  }
}
