import { campaignLevel, numberOf, type Temple } from "../data/levels/campaign";
import { DIFFICULTY_CONFIG, getMaxGradeFor, LOGIC_HZ, pickRunSeed } from "./config";
import { GameEngine } from "./engine";
import { addItem, addItemUnlimited, countItems, removeItems, removeOneAt } from "./inventory";
import {
  applyRunResult,
  CHALLENGE_RULES_VERSION,
  challengeKey,
  getChallengeBestScore,
  getLevelRecord,
  markTrainingCompleted,
  getRunStartState,
} from "./progress";
import { canPack, SaveStore, unlocked, type Command, type Checkpoint } from "./save";
import type { Difficulty, ItemGrade, ItemStack, RunResult } from "./types";

/** Adapts one recorded UI command to the matching engine method. */
export function execute(game: GameEngine, command: Command): boolean {
  switch (command[0]) {
    case "press":
      game.pressDirection(command[1]);
      return true;
    case "release":
      game.releaseDirection(command[1]);
      return true;
    case "cast":
      return game.useItem(command[1], (_, g) => g.id === command[2]);
    case "hammer":
      return game.useHammer();
    case "drop":
      return game.discard(command[1]);
  }
}

/**
 * Campaign session controller between the UI, the rules engine and SaveStore.
 *
 * Equipment belongs to the save until `start()`, which moves the loadout into
 * an active checkpoint and starts the engine with it. The active checkpoint is
 * an input log, not a state snapshot: restore rebuilds the engine and replays
 * accepted commands on exact logic steps. `settle()` is idempotent and is the
 * only place a cleared run writes items back to the locker.
 */
export class Campaign {
  private lastWrite = 0;
  private current?: GameEngine;
  constructor(readonly store: SaveStore) {}
  get data() {
    return this.store.data;
  }
  get cap() {
    return getMaxGradeFor(this.data.mode, numberOf(this.data.temple));
  }
  get slots() {
    return DIFFICULTY_CONFIG[this.data.mode].itemSlots;
  }
  get workshopOpen() {
    return getLevelRecord(this.data.progress, "normal", "qin").bestStars > 0;
  }

  recordTraining(index: number) {
    if (this.data.active) return;
    this.data.progress = markTrainingCompleted(this.data.progress, index);
    this.store.write();
  }

  resetTraining() {
    if (this.data.active) return;
    this.data.progress.trainingCompleted.fill(false);
    this.store.write();
  }

  select(mode: Difficulty, id: Temple) {
    const s = this.data;
    if (s.active || !unlocked(s.progress, mode, id)) return false;
    if (mode === s.mode && id === s.temple) return true;
    // Changing destination never discards equipment or leaves illegal stacks equipped.
    for (const item of s.pack) s.locker = addItemUnlimited(s.locker, item).stacks;
    s.pack = [];
    s.mode = mode;
    s.temple = id;
    this.store.write();
    return true;
  }

  transfer(from: "locker" | "pack", index: number) {
    const s = this.data;
    const item = s[from][index];
    if (!item || !this.workshopOpen || s.active) return false;
    const to = from === "locker" ? "pack" : "locker";
    const moved = addItem(s[to], { ...item, count: 1 }, to === "pack" ? this.slots : Infinity);
    if (!moved.ok || (to === "pack" && !canPack(s, moved.stacks))) return false;
    s[to] = moved.stacks;
    s[from] = removeOneAt(s[from], index);
    this.store.write();
    return true;
  }

  craft({ type, grade }: ItemStack) {
    const s = this.data;
    if (!this.workshopOpen || s.active || grade >= this.cap) return false;
    const take = Math.min(countItems(s.locker, type, grade), 3);
    const pack = removeItems(s.pack, type, grade, 3 - take);
    if (!pack) return false;
    const locker = removeItems(s.locker, type, grade, take)!;
    s.locker = addItemUnlimited(locker, { type, grade: (grade + 1) as ItemGrade, count: 1 }).stacks;
    s.pack = pack;
    this.store.write();
    return true;
  }

  private create(seed: number, items: ItemStack[]) {
    const { progress, mode, temple } = this.data;
    return new GameEngine(campaignLevel(temple, mode, seed), {
      difficulty: mode,
      seed,
      initialItems: items,
      ...getRunStartState(progress, mode, temple),
    });
  }

  start(seed = pickRunSeed()) {
    const s = this.data;
    if (
      s.active ||
      !unlocked(s.progress, s.mode, s.temple) ||
      !canPack(s, s.pack) ||
      !Number.isInteger(seed) ||
      seed < 0 ||
      seed > 0xffffffff
    )
      throw Error("Invalid departure");
    const game = this.create(seed, s.pack);
    s.active = { rules: CHALLENGE_RULES_VERSION, seed, items: s.pack, step: 0, commands: [] };
    this.current = game;
    this.lastWrite = 0;
    s.pack = [];
    this.store.write();
    return game;
  }

  // Rebuild only from accepted inputs. The original target is recorded so
  // changing viewport size cannot change the effects of a previous cast.
  restore() {
    const a = this.data.active;
    if (!a || a.rules !== CHALLENGE_RULES_VERSION) throw Error("Incompatible checkpoint");
    const game = this.create(a.seed, a.items);
    for (const [step, command] of a.commands) {
      game.tick((step - game.logicStep) / LOGIC_HZ);
      if (game.result || !execute(game, command)) throw Error("Invalid input");
    }
    game.tick((a.step - game.logicStep) / LOGIC_HZ);
    if (game.result || game.logicStep !== a.step) throw Error("Invalid checkpoint");
    this.current = game;
    return game;
  }

  cancelInvalidCheckpoint() {
    const s = this.data;
    if (!s.active) return;
    s.pack = s.active.items;
    s.active = null;
    this.store.write();
  }

  input(game: GameEngine, command: Command) {
    const a = this.data.active;
    if (!a || this.current !== game || game.result || !execute(game, command)) return false;
    a.commands.push([game.logicStep, command]);
    a.step = game.logicStep;
    return true;
  }

  checkpoint(game: GameEngine, force = false) {
    const s = this.data,
      a = s.active;
    if (!a || this.current !== game) return;
    for (const type of game.discoveredItems) {
      if (!s.discovered.includes(type)) {
        s.discovered.push(type);
        force = true;
      }
    }
    if (game.result) this.settle(a, game.result);
    else if (force || game.logicStep - this.lastWrite >= LOGIC_HZ) {
      a.step = game.logicStep;
      this.lastWrite = a.step;
      this.store.write();
    }
  }

  abandon(game: GameEngine) {
    const s = this.data;
    if (!s.active || this.current !== game || game.result) return;
    if (game.keyConsumed) getLevelRecord(s.progress, s.mode, s.temple).keyStored = false;
    s.active = null;
    this.store.write();
  }

  settle(run: Checkpoint, result: RunResult) {
    const s = this.data,
      a = s.active;
    if (
      !a ||
      a !== run ||
      result.training ||
      result.levelId !== s.temple ||
      result.seed !== a.seed ||
      result.difficulty !== s.mode
    )
      return false;
    if (result.status === "cleared") {
      for (const item of result.remainingItems) s.locker = addItemUnlimited(s.locker, item).stacks;
      const previous = getChallengeBestScore(s.progress, s.temple, a.seed);
      if (s.mode === "challenge" && (previous === undefined || previous < result.score)) {
        s.bestEquipment[challengeKey(s.temple, a.seed)] = {
          items: a.items,
          ...getRunStartState(s.progress, s.mode, s.temple),
        };
      }
    }
    s.progress = applyRunResult(s.progress, s.mode, s.temple, result);
    s.active = null;
    this.store.write();
    return true;
  }
}
