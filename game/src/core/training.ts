import { trainingRoom, type Trial } from "../data/levels/training";
import { GameEngine } from "./engine";
import { DIFFICULTY_CONFIG, getMaxGradeFor, getStackLimit } from "./config";
import { addItem, removeOneAt, synthesize } from "./inventory";
import type { ItemStack } from "./types";

export type Recovery = "spotted" | "caught" | "expired";
export type LessonState = "playing" | "checkpoint" | "complete";

/**
 * One Trial Court lesson. TrainingSession owns its own temporary bench and
 * pack and never receives a Campaign, SaveStore or formal progression; the
 * GameEngine is always constructed with `training: true`.
 */
export class TrainingSession {
  game: GameEngine;
  stage = 0;
  state: LessonState = "playing";
  readonly stages: number;
  locker: ItemStack[] = [];
  pack: ItemStack[] = [];

  constructor(readonly trial: Trial) {
    this.stages = trial === "tools" ? 4 : trial === "escape" ? 2 : 1;
    this.game = this.spawn();
  }

  private spawn() {
    const { level, initialItems } = trainingRoom(this.trial, this.stage);
    return new GameEngine(level, { training: true, difficulty: "normal", seed: 31, initialItems });
  }

  reset() {
    this.state = "playing";
    this.locker = [];
    this.pack = [];
    this.game = this.spawn();
  }

  next() {
    if (this.state !== "checkpoint") return;
    this.stage++;
    this.reset();
  }

  // The practice bench never receives a campaign, store, or player inventory.
  get benchStep() {
    if (this.pack.length) return 3;
    if (this.locker.some((item) => item.grade === 1)) return 2;
    return this.locker[0]?.count === getStackLimit(0) ? 1 : 0;
  }

  practice() {
    if (this.trial !== "craft" || this.state !== "playing") return;
    const cap = getMaxGradeFor("normal", 1);
    if (this.benchStep === 0) {
      this.locker = addItem(this.locker, { type: "speed", grade: 0, count: 1 }, 1).stacks;
    } else if (this.benchStep === 1) {
      this.locker = synthesize(this.locker, "speed", 0, cap).stacks;
    } else {
      const i = this.locker.findIndex((item) => item.grade === 1);
      const item = this.locker[i];
      if (!item || item.grade > cap) return;
      const result = addItem(this.pack, { ...item, count: 1 }, DIFFICULTY_CONFIG.normal.itemSlots);
      if (!result.ok) return;
      this.pack = result.stacks;
      this.locker = removeOneAt(this.locker, i);
      this.state = "complete";
    }
  }

  private achieved() {
    const g = this.game;
    switch (this.trial) {
      case "tools":
        return g.lessonEvents.has((["phase", "trap", "smoke", "buff"] as const)[this.stage]);
      case "hammer":
        return g.shatterScore > 0 && g.lessonEvents.has("respawn");
      case "relic":
        return g.relicAcquiredThisRun && g.shatterScore > 0;
      default:
        return g.status === "cleared";
    }
  }

  private recovery(): Recovery | undefined {
    const g = this.game;
    if (this.trial === "relic" && g.relicAcquiredThisRun && !g.guardians.some((h) => h.condition === "chaos"))
      return "expired";
    if (
      this.trial === "hammer" &&
      !g.inventory.length &&
      !g.shatterScore &&
      !g.guardians.some((h) => h.condition === "petrify")
    )
      return "expired";
    if (this.trial === "tools" && !g.inventory.length && !g.smokes.length && !g.traps.length)
      return "expired";
  }

  advance(dt: number): Recovery | undefined {
    if (this.state !== "playing" || this.trial === "craft") return;
    this.game.tick(dt);
    if (this.trial === "quiet" && this.game.lessonEvents.has("alert")) {
      this.reset();
      return "spotted";
    }
    if (this.game.status === "failed" || (this.trial !== "doll" && this.game.usedDoll)) {
      this.reset();
      return "caught";
    }
    if (this.achieved()) {
      this.state = this.stage + 1 === this.stages ? "complete" : "checkpoint";
      return;
    }
    const reason = this.recovery();
    if (reason) this.reset();
    return reason;
  }
}
