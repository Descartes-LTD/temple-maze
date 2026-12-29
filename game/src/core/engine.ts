/**
 * Deterministic, renderer-independent rules engine.
 *
 * The simulation advances in fixed 60 Hz logic steps. Views read the current
 * state plus `previousPlayerPose`/`stepFraction` for smooth presentation, but
 * all collision, pickup, control and result decisions stay on logic steps.
 * Per-run randomness is split into named streams derived from the run seed.
 */
import {
  ALERT_SECONDS,
  BASE_FOOTSTEP_RADIUS,
  BASE_PLAYER_SPEED_TILES,
  CHALLENGE_GEM_MULTIPLIER,
  CHALLENGE_NO_DAMAGE_BONUS,
  CHALLENGE_TIME_BONUS_PER_SECOND,
  COIN_VALUE,
  CONTROL_DURATIONS,
  CONTROL_ITEM_TYPES,
  DIFFICULTY_CONFIG,
  DOLL_COUNT,
  FRENZY_SPEED_MUL,
  GEM_VALUES,
  GUARDIAN_CONFIG,
  GUARDIAN_IDS,
  HAMMER_COOLDOWN_SECONDS,
  HAMMER_LOCK_SECONDS,
  INPUT_BUFFER_SECONDS,
  INVULNERABLE_AFTER_DOLL_SECONDS,
  ITEM_STAND_COUNT,
  ITEM_TYPES,
  LIGHT_FOOT_DURATION,
  LIGHT_FOOT_REDUCTION,
  LOGIC_HZ,
  RELIC_CHAOS_SECONDS,
  RELIC_SCORE,
  SHATTER_BASE_SCORE,
  SHATTER_CHAIN_WINDOW_SECONDS,
  SMOKE_DURATION,
  SPEED_BONUS,
  SPEED_DURATION,
  TRAP_GROUND_LIFETIME_SECONDS,
  getGradeWeightsFor,
  getMaxGradeFor,
} from "./config";
import type { DifficultyConfig } from "./config";
import {
  ALL_DIRECTIONS,
  DIRECTION_DELTA,
  OPPOSITE_DIRECTION,
  bfsDistances,
  distanceFromMap,
  inBounds,
  isFloor,
  manhattan,
  neighbor,
  pointKey,
  pointsEqual,
} from "./grid";
import { addItem, cloneStacks, removeOneAt } from "./inventory";
import { getCoinKeys, validateLevel } from "./level";
import { hashStringToSeed, Rng } from "./rng";
import type {
  Border,
  Direction,
  Difficulty,
  GuardianBehavior,
  GuardianCondition,
  GuardianId,
  ItemGrade,
  ItemStack,
  ItemType,
  LevelDefinition,
  Point,
  RunOptions,
  RunResult,
  RunStatus,
} from "./types";

export interface PlayerRuntime {
  tile: Point;
  moveDir: Direction | null;
  /** Offset from the last visited centre along moveDir. Negative on a U-turn. */
  stepAcc: number;
  lastDir: Direction;
  heldDirection: Direction | null;
  bufferedDirection: Direction | null;
  bufferedUntil: number;
  speedBuffUntil: number;
  speedBuffBonus: number;
  lightFootUntil: number;
  lightFootReduction: number;
  invulnerableUntil: number;
  actionLockUntil: number;
  dolls: number;
}

export interface GuardianRuntime {
  id: GuardianId;
  home: Point;
  patrolAnchor: Point;
  tile: Point;
  moveDir: Direction | null;
  stepAcc: number;
  lastDir: Direction | null;
  behavior: GuardianBehavior;
  condition: GuardianCondition;
  conditionEndsAt: number;
  alertEndsAt: number;
  respawnAt: number;
}

export interface TrapRuntime {
  tile: Point;
  grade: ItemGrade;
  expiresAt: number;
}

export interface SmokeRuntime {
  tile: Point;
  endsAt: number;
}

export interface ItemStandRuntime {
  reward?: boolean;
  type: ItemType;
  grade: ItemGrade;
}

/**
 * Owns one run's state and transitions. Construct with a validated level and
 * a run seed; callers drive it through `tick`, input methods and item/hammer
 * methods. Two engines with the same level, seed, options and input sequence
 * produce the same result at 30, 60 or 120 FPS because input is sampled per
 * logic step.
 */
export class GameEngine {
  readonly level: LevelDefinition;
  readonly difficulty: Difficulty;
  readonly difficultyConfig: DifficultyConfig;
  readonly seed: number;
  readonly training: boolean;
  readonly lessonEvents = new Set<"alert" | "phase" | "trap" | "smoke" | "buff" | "respawn">();

  readonly player: PlayerRuntime;
  readonly guardians: GuardianRuntime[];
  readonly coins: Set<string>;
  readonly gems: Map<string, number>;
  readonly itemStands: Map<string, ItemStandRuntime>;
  readonly totalCoins: number;

  inventory: ItemStack[];
  readonly discoveredItems = new Set<ItemType>();
  blockedPickups = 0;
  lastPickup: ItemStandRuntime | null = null;

  keyTile: Point | null = null;
  hiddenWallTile: Point | null = null;
  keyHeld: boolean;
  keyFoundThisRun = false;
  keyConsumed = false;
  readonly carriedKeyAtStart: boolean;
  readonly relicAlreadyObtained: boolean;
  relicAcquiredThisRun = false;

  finalFrenzy = false;
  exitOpen = false;
  exitGateIndex = -1;
  exitGate: Point | null = null;

  traps: TrapRuntime[] = [];
  smokes: SmokeRuntime[] = [];
  toolCooldownUntil = 0;

  shatterChainIndex = -1;
  lastShatterAt = Number.NEGATIVE_INFINITY;
  usedDoll = false;
  killBeforeFrenzy = false;

  coinScore = 0;
  gemScore = 0;
  shatterScore = 0;
  relicScore = 0;

  private _elapsed = 0;
  private steps = 0;
  private pendingSteps = 0;
  // Last completed movement interval, for presentation between fixed ticks.
  private readonly previousPose: Pick<PlayerRuntime, "tile" | "moveDir" | "stepAcc" | "dolls">;
  private _status: RunStatus = "playing";
  private _result: RunResult | null = null;
  private readonly dollRng: Rng;
  private readonly exitRng: Rng;
  private readonly floorDistCache = new Map<string, number[][]>();

  constructor(level: LevelDefinition, options: RunOptions) {
    if (level.lesson && !options.training) throw Error("Lessons require training mode");
    const validation = validateLevel(level);
    if (!validation.ok) {
      throw new Error(`Invalid level ${level.id}: ${validation.errors.join("; ")}`);
    }
    this.level = level;
    this.difficulty = options.difficulty;
    this.difficultyConfig = DIFFICULTY_CONFIG[options.difficulty];
    this.seed = options.seed;
    this.training = Boolean(options.training);
    // Keep independent RNG streams so adding a draw in one subsystem does not
    // change the result of another subsystem for the same seed.
    const stream = (name: string) => new Rng(hashStringToSeed(`${this.seed}:${name}`));
    this.dollRng = stream("dolls");
    this.exitRng = stream("exit");

    this.relicAlreadyObtained = Boolean(options.relicAlreadyObtained);
    this.carriedKeyAtStart = !this.relicAlreadyObtained && Boolean(options.carriedKey);
    this.keyHeld = this.carriedKeyAtStart;

    if (!this.relicAlreadyObtained && level.hiddenWallCandidates.length) {
      this.hiddenWallTile = stream("wall").pick(level.hiddenWallCandidates);
    }
    if (!this.relicAlreadyObtained && !this.carriedKeyAtStart && level.treasureSpots.length) {
      this.keyTile = stream("key").pick(level.treasureSpots);
    }

    this.itemStands = level.lesson ? new Map() : this.createItemStands(stream("stands"));

    this.coins = getCoinKeys(level);
    this.totalCoins = this.coins.size;
    this.gems = new Map(level.gemSpawns.map((gem) => [pointKey(gem), gem.grade]));

    this.player = {
      tile: { ...level.start },
      moveDir: null,
      stepAcc: 0,
      lastDir: "up",
      heldDirection: null,
      bufferedDirection: null,
      bufferedUntil: 0,
      speedBuffUntil: 0,
      speedBuffBonus: 0,
      lightFootUntil: 0,
      lightFootReduction: 0,
      invulnerableUntil: 0,
      actionLockUntil: 0,
      dolls: DOLL_COUNT,
    };

    this.previousPose = { tile: this.player.tile, moveDir: null, stepAcc: 0, dolls: DOLL_COUNT };
    const floorTiles = this.collectFloorTiles();
    this.guardians = GUARDIAN_IDS.slice(0, level.altars.length).map((id, index) => {
      const home = { ...(level.altars[index] as Point) };
      return {
        id,
        home,
        patrolAnchor: this.findNearestFloorToCorner(GUARDIAN_CONFIG[id].corner, floorTiles),
        tile: { ...home },
        moveDir: null,
        stepAcc: 0,
        lastDir: null,
        behavior: "patrol",
        condition: "normal",
        conditionEndsAt: 0,
        alertEndsAt: 0,
        respawnAt: 0,
      } satisfies GuardianRuntime;
    });

    this.inventory = cloneStacks(options.initialItems ?? []);
    if (level.lesson?.gate === "open") this.openExit();
  }

  get elapsedSeconds(): number {
    return this._elapsed;
  }

  get logicStep(): number {
    return this.steps;
  }

  get previousPlayerPose(): Readonly<typeof this.previousPose> {
    return this.previousPose;
  }

  get stepFraction() {
    return Math.max(0, Math.min(1, this.pendingSteps));
  }

  get status(): RunStatus {
    return this._status;
  }

  get result(): RunResult | null {
    return this._result;
  }

  get remainingGems(): number {
    return this.gems.size;
  }

  get remainingCollectibles(): number {
    return this.coins.size + this.gems.size;
  }

  get hammerCooldownRemaining(): number {
    return Math.max(0, this.toolCooldownUntil - this._elapsed);
  }

  get currentScore(): number {
    return this.coinScore + this.gemScore + this.shatterScore + this.relicScore;
  }

  get itemSlotsLimit(): number {
    return this.difficultyConfig.itemSlots;
  }

  get playerNoiseRadius(): number {
    return this.computePlayerNoiseRadius();
  }

  get detectRange(): number {
    return this.level.baseParams.detectRange * this.difficultyConfig.detectMul;
  }

  get chaseRange(): number {
    return this.level.baseParams.chaseRange * this.difficultyConfig.chaseMul;
  }

  // ---------------------------------------------------------------------------
  // Setup helpers
  // ---------------------------------------------------------------------------

  private collectFloorTiles(): Point[] {
    const result: Point[] = [];
    for (let y = 0; y < this.level.grid.length; y += 1) {
      const row = this.level.grid[y] ?? "";
      for (let x = 0; x < row.length; x += 1) {
        if (row[x] === ".") result.push({ x, y });
      }
    }
    return result;
  }

  private findNearestFloorToCorner(corner: "topLeft" | "topRight" | "bottomLeft" | "bottomRight", floorTiles: Point[]): Point {
    const width = this.level.grid[0]?.length ?? 0;
    const height = this.level.grid.length;
    const target = {
      topLeft: { x: 0, y: 0 },
      topRight: { x: width - 1, y: 0 },
      bottomLeft: { x: 0, y: height - 1 },
      bottomRight: { x: width - 1, y: height - 1 },
    }[corner];
    let best = floorTiles[0] ?? { x: 0, y: 0 };
    let bestDistance = Number.POSITIVE_INFINITY;
    for (const tile of floorTiles) {
      const d = manhattan(tile, target);
      if (d < bestDistance) {
        bestDistance = d;
        best = tile;
      }
    }
    return { x: best.x, y: best.y };
  }

  private rollGrade(rng: Rng): ItemGrade {
    const weights = getGradeWeightsFor(this.difficulty, this.level.levelNumber);
    const picked = rng.weightedIndex(weights);
    const cap = getMaxGradeFor(this.difficulty, this.level.levelNumber);
    return Math.max(0, Math.min(4, Math.min(picked, cap))) as ItemGrade;
  }

  private createItemStands(rng: Rng): Map<string, ItemStandRuntime> {
    const stands = new Map<string, ItemStandRuntime>();
    const rewards = this.level.rewardSpots ?? [];
    const count = ITEM_STAND_COUNT[this.difficulty] - rewards.length;
    const candidates = this.level.itemCandidates;
    const fromStart = bfsDistances(this.level.grid, this.level.start, (point) => isFloor(this.level.grid, point));
    let selected: Point[];
    if (this.difficulty === "challenge") {
      selected = rng.shuffle(candidates).slice(0, count);
    } else {
      const sorted = [...candidates].sort(
        (a, b) => distanceFromMap(fromStart, a) - distanceFromMap(fromStart, b),
      );
      const guaranteed = sorted[0];
      const rest = sorted.slice(1);
      selected = guaranteed ? [guaranteed, ...rng.shuffle(rest).slice(0, Math.max(0, count - 1))] : [];
    }
    selected.forEach((point, index) => {
      const isGuaranteed = index === 0 && this.difficulty !== "challenge";
      const type = isGuaranteed ? rng.pick(CONTROL_ITEM_TYPES) : rng.pick(ITEM_TYPES);
      stands.set(pointKey(point), { type, grade: this.rollGrade(rng) });
    });
    // A replay after claiming the relic still needs a way to earn the shatter
    // star. Keep the supply identical for every run of the same seed.
    if (![...stands.values()].some((stand) => stand.type === "petrify")) {
      const stand = rng.pick([...stands.values()]);
      stand.type = "petrify";
    }
    // Keep a shatter opportunity on the main route. Alcoves offer escape tools
    // at the level cap, reserving perfect drops for the regular random rolls.
    const cap = getMaxGradeFor(this.difficulty, this.level.levelNumber);
    rewards.forEach((point, i) => {
      stands.set(pointKey(point), {
        type: i === 0 ? "smoke" : "phase",
        grade: cap === 4 ? 3 : cap,
        reward: true,
      });
    });
    return stands;
  }

  // ---------------------------------------------------------------------------
  // Input
  // ---------------------------------------------------------------------------

  pressDirection(direction: Direction): void {
    if (this._status !== "playing") return;
    this.player.heldDirection = direction;
    if (this.player.stepAcc === 0) this.player.moveDir = null;
    if (this.player.moveDir === OPPOSITE_DIRECTION[direction]) {
      // Keep the same world position and logical tile. The unvisited end
      // of this edge must never give pickups or trigger a collision.
      this.player.stepAcc = -this.player.stepAcc;
      this.player.moveDir = direction;
      this.player.lastDir = direction;
      this.player.bufferedDirection = null;
      return;
    }
    this.player.bufferedDirection = direction;
    this.player.bufferedUntil = this._elapsed + INPUT_BUFFER_SECONDS;
  }

  releaseDirection(direction: Direction): void {
    if (this.player.heldDirection !== direction) return;
    this.player.heldDirection = null;
    this.player.bufferedDirection = null;
    // Settle at the nearest centre. Finish the second half at normal speed
    // so releasing repeatedly cannot accelerate collection.
    if (Math.abs(this.player.stepAcc) < 0.5) {
      this.player.moveDir = null;
      this.player.stepAcc = 0;
    } else if (this.player.moveDir && this.player.stepAcc < 0) {
      this.player.moveDir = OPPOSITE_DIRECTION[this.player.moveDir];
      this.player.stepAcc = -this.player.stepAcc;
    }
  }

  // ---------------------------------------------------------------------------
  // Fixed-step simulation. Frames and input events can both advance the clock.
  // ---------------------------------------------------------------------------

  /**
   * Advances the simulation by `dt` seconds, running zero or more complete
   * 60 Hz steps. `beforeStep` sees the step index before each step so replays
   * can submit commands on exact logic boundaries instead of on render frames.
   */
  tick(dt: number, beforeStep?: (step: number) => void): void {
    if (this._status !== "playing") return;
    if (!Number.isFinite(dt) || dt <= 0) return;

    this.pendingSteps += dt * LOGIC_HZ;
    while (this.pendingSteps >= 1 - 1e-9 && this._status === "playing") {
      this.pendingSteps -= 1;
      beforeStep?.(this.steps);
      this.step();
    }
  }

  private step(): void {
    const prev = this.previousPose;
    prev.tile = this.player.tile;
    prev.moveDir = this.player.moveDir;
    prev.stepAcc = this.player.stepAcc;
    prev.dolls = this.player.dolls;
    this._elapsed = ++this.steps / LOGIC_HZ;
    this.processTimers();
    // Expired control or invulnerability exposes an existing overlap before
    // either actor moves. New contacts are checked after each side's move.
    this.resolveCatches();
    if (this._status !== "playing") return;
    this.updatePlayer(1 / LOGIC_HZ);
    if (this._status !== "playing") return;
    this.resolveCatches();
    if (this._status !== "playing") return;
    this.updatePerception();
    this.updateGuards(1 / LOGIC_HZ);
    if (this._status !== "playing") return;
    this.resolveCatches();
  }

  private processTimers(): void {
    for (const guardian of this.guardians) {
      if (guardian.condition === "respawn") {
        if (this._elapsed >= guardian.respawnAt) this.respawnGuardian(guardian);
        continue;
      }
      if (guardian.condition !== "normal") {
        if (this._elapsed >= guardian.conditionEndsAt) this.endControl(guardian);
        continue;
      }
      if (guardian.behavior === "alert" && this._elapsed >= guardian.alertEndsAt) {
        const distance = this.getFloorDistanceBetween(this.player.tile, guardian.tile);
        guardian.behavior =
          this.finalFrenzy || (distance >= 0 && distance <= this.chaseRange) ? "hunt" : "patrol";
        guardian.alertEndsAt = 0;
      }
    }
    this.traps = this.traps.filter((trap) => trap.expiresAt > this._elapsed);
    this.smokes = this.smokes.filter((smoke) => smoke.endsAt > this._elapsed);
  }

  private updatePlayer(dt: number): void {
    if (this._elapsed < this.player.actionLockUntil) return;
    if (!this.player.moveDir) this.tryStartPlayerStep();
    const player = this.player;
    if (!player.moveDir) return;
    const speed = BASE_PLAYER_SPEED_TILES *
      (this._elapsed < player.speedBuffUntil ? 1 + player.speedBuffBonus : 1);
    const returning = player.stepAcc < 0;
    const threshold = returning ? 0 : 1;
    player.stepAcc += speed * dt;
    if (player.stepAcc < threshold - 1e-9) return;

    const remainder = Math.max(0, player.stepAcc - threshold);
    player.lastDir = player.moveDir;
    if (!returning) player.tile = neighbor(player.tile, player.moveDir);
    player.moveDir = null;
    player.stepAcc = 0;
    if (!returning) {
      this.handlePlayerEnterTile();
      if (this._status !== "playing") return;
    }
    this.tryStartPlayerStep();
    if (player.moveDir) player.stepAcc = remainder;
  }

  private tryStartPlayerStep(): void {
    let desired: Direction | null = null;
    if (this.player.bufferedDirection && this._elapsed <= this.player.bufferedUntil) {
      desired = this.player.bufferedDirection;
    } else if (this.player.bufferedDirection) {
      this.player.bufferedDirection = null;
    }
    if (!desired) desired = this.player.heldDirection;
    if (!desired) return;

    const target = neighbor(this.player.tile, desired);
    if (isFloor(this.level.grid, target)) {
      this.player.moveDir = desired;
      this.player.stepAcc = 0;
      this.player.bufferedDirection = null;
      return;
    }

    if (this.hiddenWallTile && pointsEqual(target, this.hiddenWallTile) && this.keyHeld) {
      this.player.bufferedDirection = null;
      this.player.moveDir = null;
      this.player.stepAcc = 0;
      this.triggerRelic();
      return;
    }

    // blocked: stop at the current tile center; a still-held key may retry on
    // later ticks, while a stale buffer is discarded.
    this.player.bufferedDirection = null;
    this.player.moveDir = null;
    this.player.stepAcc = 0;
  }

  private handlePlayerEnterTile(): void {
    const key = pointKey(this.player.tile);
    if (this.coins.delete(key)) this.coinScore += COIN_VALUE;

    const gemGrade = this.gems.get(key);
    if (gemGrade !== undefined) {
      this.gems.delete(key);
      const baseValue = GEM_VALUES[gemGrade] ?? 0;
      this.gemScore +=
        baseValue * (this.difficulty === "challenge" ? CHALLENGE_GEM_MULTIPLIER : 1);
    }

    if (this.keyTile && pointsEqual(this.keyTile, this.player.tile)) {
      this.keyTile = null;
      this.keyHeld = true;
      this.keyFoundThisRun = true;
    }

    const stand = this.itemStands.get(key);
    if (stand) {
      const addition = addItem(
        this.inventory,
        { type: stand.type, grade: stand.grade, count: 1 },
        this.difficultyConfig.itemSlots,
      );
      if (addition.ok) {
        this.discoveredItems.add(stand.type);
        this.inventory = addition.stacks;
        this.lastPickup = stand;
        this.itemStands.delete(key);
      } else this.blockedPickups++;
    }

    if (this.exitOpen && this.exitGate && pointsEqual(this.player.tile, this.exitGate)) {
      this.clearLevel();
      return;
    }

    if ((!this.level.lesson || this.level.lesson.gate === "collect") && !this.finalFrenzy && this.remainingCollectibles === 0) {
      this.triggerFinalFrenzy();
    }
  }

  private triggerRelic(): void {
    if (!this.hiddenWallTile) return;
    this.hiddenWallTile = null;
    this.keyHeld = false;
    this.keyConsumed = true;
    this.relicAcquiredThisRun = true;
    this.relicScore += RELIC_SCORE;

    const base = RELIC_CHAOS_SECONDS;
    const duration = this.computeControlDuration(base);
    for (const guardian of this.guardians) {
      if (guardian.condition === "respawn") continue;
      this.applyControl(guardian, "chaos", duration);
    }
  }

  // ---------------------------------------------------------------------------
  // Items and hammer
  // ---------------------------------------------------------------------------

  /**
   * Returns the guard a control item / hammer preview would target without
   * consuming anything. HUD highlights and actual casts must call this same
   * method so priority (frenzy, hunt, patrol) and BFS distance never diverge.
   * `isVisible` is supplied by the active view: camera + LOS in 3D, and the
   * all-visible stub in the 2D rule debugger.
   */
  lockTarget(isVisible: (tile: Point, guardian: GuardianRuntime) => boolean): GuardianRuntime | null {
    const candidates = this.guardians.filter(
      g => g.condition === "normal" && isVisible(g.tile, g),
    );
    if (!candidates.length) return null;
    const distances = this.getFloorDistanceMapFrom(this.player.tile);
    const priority = (g: GuardianRuntime) => g.behavior === "frenzy" ? 0 : g.behavior === "hunt" ? 1 : 2;
    return candidates.sort((a, b) => priority(a) - priority(b) ||
      distanceFromMap(distances, a.tile) - distanceFromMap(distances, b.tile))[0];
  }

  discard(slotIndex: number): boolean {
    if (this._status !== "playing" || !this.inventory[slotIndex]) return false;
    this.inventory = removeOneAt(this.inventory, slotIndex);
    return true;
  }

  /**
   * Uses the stack at `slotIndex`. Phase/petrify require a visible normal
   * guardian and resolve through `lockTarget`; traps and smoke drop on the
   * player tile, buffs apply to the player. Returns false without consuming
   * when the item has no valid target (or the slot is empty).
   */
  useItem(slotIndex: number, isVisible: (tile: Point, guardian: GuardianRuntime) => boolean): boolean {
    if (this._status !== "playing") return false;
    const stack = this.inventory[slotIndex];
    if (!stack) return false;
    const { type, grade } = stack;

    let target: GuardianRuntime | null = null;
    if (type === "phase" || type === "petrify") {
      target = this.lockTarget(isVisible);
      if (!target) return false;
    }

    this.inventory = removeOneAt(this.inventory, slotIndex);
    if (this.training) {
      if (type === "phase") this.lessonEvents.add("phase");
      if (type === "speed" || type === "lightFoot") this.lessonEvents.add("buff");
    }

    switch (type) {
      case "phase":
      case "petrify": {
        if (!target) return false;
        const base = CONTROL_DURATIONS[type][grade] ?? 0;
        this.applyControl(target, type, this.computeControlDuration(base));
        break;
      }
      case "trap": {
        this.traps = [
          {
            tile: { ...this.player.tile },
            grade,
            expiresAt: this._elapsed + TRAP_GROUND_LIFETIME_SECONDS,
          },
        ];
        break;
      }
      case "smoke": {
        const base = SMOKE_DURATION[grade] ?? 0;
        this.smokes.push({
          tile: { ...this.player.tile },
          endsAt: this._elapsed + base * (this.finalFrenzy ? 2 : 1),
        });
        break;
      }
      case "speed": {
        this.player.speedBuffBonus = SPEED_BONUS[grade] ?? 0;
        this.player.speedBuffUntil = this._elapsed + (SPEED_DURATION[grade] ?? 0);
        break;
      }
      case "lightFoot": {
        this.player.lightFootReduction = LIGHT_FOOT_REDUCTION[grade] ?? 0;
        this.player.lightFootUntil = this._elapsed + (LIGHT_FOOT_DURATION[grade] ?? 0);
        break;
      }
    }
    return true;
  }

  useHammer(): boolean {
    if (
      this._status !== "playing" ||
      this._elapsed < this.toolCooldownUntil ||
      this._elapsed < this.player.actionLockUntil
    ) {
      return false;
    }
    const targets = this.guardians.filter(
      (guardian) =>
        (guardian.condition === "petrify" || guardian.condition === "chaos") &&
        manhattan(guardian.tile, this.player.tile) <= 1,
    );
    if (targets.length === 0) return false;
    targets.sort(
      (a, b) => manhattan(a.tile, this.player.tile) - manhattan(b.tile, this.player.tile),
    );
    const target = targets[0];
    if (!target) return false;

    this.toolCooldownUntil = this._elapsed + HAMMER_COOLDOWN_SECONDS;
    this.player.actionLockUntil = this._elapsed + HAMMER_LOCK_SECONDS;
    this.player.moveDir = null;
    this.player.stepAcc = 0;
    this.shatterGuardian(target);
    return true;
  }

  private shatterGuardian(guardian: GuardianRuntime): void {
    if (this._elapsed - this.lastShatterAt > SHATTER_CHAIN_WINDOW_SECONDS) {
      this.shatterChainIndex = 0;
    } else {
      this.shatterChainIndex = Math.min(this.shatterChainIndex + 1, 3);
    }
    const value = SHATTER_BASE_SCORE * 2 ** this.shatterChainIndex;
    this.lastShatterAt = this._elapsed;
    this.shatterScore += value;
    if (!this.finalFrenzy) this.killBeforeFrenzy = true;

    guardian.condition = "respawn";
    guardian.respawnAt = this._elapsed + this.difficultyConfig.respawnSeconds;
    guardian.conditionEndsAt = 0;
    guardian.alertEndsAt = 0;
    guardian.moveDir = null;
    guardian.stepAcc = 0;
  }

  private computeControlDuration(baseSeconds: number): number {
    const resistance = this.difficultyConfig.controlResistance;
    return baseSeconds * (1 - resistance) * (this.finalFrenzy ? 2 : 1);
  }

  private applyControl(guardian: GuardianRuntime, condition: GuardianCondition, duration: number): void {
    if (guardian.condition === "respawn") return;
    if (this.training && condition === "trap") this.lessonEvents.add("trap");
    guardian.condition = condition;
    guardian.conditionEndsAt = this._elapsed + duration;
    guardian.alertEndsAt = 0;
    guardian.moveDir = null;
    guardian.stepAcc = 0;
  }

  private endControl(guardian: GuardianRuntime): void {
    guardian.condition = "normal";
    guardian.conditionEndsAt = 0;
    guardian.alertEndsAt = 0;
    guardian.moveDir = null;
    guardian.stepAcc = 0;
    guardian.behavior = this.finalFrenzy ? "frenzy" : "patrol";
  }

  private respawnGuardian(guardian: GuardianRuntime): void {
    if (this.training) this.lessonEvents.add("respawn");
    guardian.tile = { ...guardian.home };
    guardian.condition = "normal";
    guardian.conditionEndsAt = 0;
    guardian.alertEndsAt = 0;
    guardian.respawnAt = 0;
    guardian.moveDir = null;
    guardian.stepAcc = 0;
    guardian.lastDir = null;
    guardian.behavior = this.finalFrenzy ? "frenzy" : "patrol";
  }

  // ---------------------------------------------------------------------------
  // Guardian perception and movement
  // ---------------------------------------------------------------------------

  private updatePerception(): void {
    if (this.finalFrenzy) {
      for (const guardian of this.guardians) {
        if (guardian.condition === "normal" && guardian.behavior !== "frenzy") {
          guardian.behavior = "frenzy";
          guardian.alertEndsAt = 0;
          guardian.moveDir = null;
          guardian.stepAcc = 0;
        }
      }
      return;
    }

    const threshold = this.detectRange + this.computePlayerNoiseRadius();
    for (const guardian of this.guardians) {
      if (guardian.condition !== "normal") continue;
      const distance = this.getFloorDistanceBetween(this.player.tile, guardian.tile);
      if (guardian.behavior === "patrol") {
        if (distance >= 0 && distance <= threshold) {
          if (this.training) this.lessonEvents.add("alert");
          guardian.behavior = "alert";
          guardian.alertEndsAt = this._elapsed + ALERT_SECONDS;
          guardian.moveDir = null;
          guardian.stepAcc = 0;
        }
      } else if (guardian.behavior === "hunt") {
        if (distance < 0 || distance > this.chaseRange) guardian.behavior = "patrol";
      } else if (guardian.behavior === "frenzy") {
        // safety: frenzy only exists during finalFrenzy
        guardian.behavior = "patrol";
      }
    }
  }

  private updateGuards(dt: number): void {
    for (const guardian of this.guardians) {
      if (guardian.condition !== "normal") continue;
      if (guardian.behavior === "alert") continue;

      if (!guardian.moveDir) {
        const direction = this.chooseGuardDirection(guardian);
        if (!direction) continue;
        guardian.moveDir = direction;
        guardian.stepAcc = 0;
      }

      const direction = guardian.moveDir;
      const next = neighbor(guardian.tile, direction);
      // Smoke can appear after a guard has already committed to a step.
      if (this.isSmokeTile(next)) {
        if (this.training) this.lessonEvents.add("smoke");
        guardian.moveDir = null;
        guardian.stepAcc = 0;
        continue;
      }
      guardian.stepAcc += this.getGuardSpeed(guardian) * dt;
      if (guardian.stepAcc < 1 - 1e-9) continue;
      const remainder = Math.max(0, guardian.stepAcc - 1);
      guardian.moveDir = null;
      guardian.stepAcc = 0;
      guardian.lastDir = direction;
      guardian.tile = { ...next };

      const trapIndex = this.traps.findIndex(
        (trap) => pointsEqual(trap.tile, next) && trap.expiresAt > this._elapsed,
      );
      if (trapIndex >= 0) {
        const trap = this.traps[trapIndex] as TrapRuntime;
        this.traps.splice(trapIndex, 1);
        const base = CONTROL_DURATIONS.trap[trap.grade] ?? 0;
        this.applyControl(guardian, "trap", this.computeControlDuration(base));
        continue;
      }

      // prepare the next step immediately (the next tick will accumulate into it)
      guardian.moveDir = this.chooseGuardDirection(guardian);
      if (guardian.moveDir) guardian.stepAcc = remainder;
    }
  }

  private getGuardSpeed(guardian: GuardianRuntime): number {
    let speed =
      BASE_PLAYER_SPEED_TILES *
      this.level.baseParams.guardianSpeed *
      this.difficultyConfig.speedMul;
    if (guardian.behavior === "frenzy") speed *= FRENZY_SPEED_MUL;
    if (guardian.id === "red" && this.totalCoins > 0) {
      const remainingRatio = this.coins.size / this.totalCoins;
      if (remainingRatio < 0.2) speed *= 1.06;
      if (this.level.levelNumber === 5 && remainingRatio < 0.1) speed *= 1.06;
    }
    return speed;
  }

  private guardTarget(guardian: GuardianRuntime): Point {
    if (guardian.behavior === "frenzy") return this.player.tile;
    if (guardian.behavior === "patrol") return guardian.patrolAnchor;

    const playerTile = this.player.tile;
    const facing = this.player.lastDir;
    switch (guardian.id) {
      case "red":
        return playerTile;
      case "pink": {
        if (facing === "up") {
          // retained original "up" targeting quirk: 4 up and 4 left
          return { x: playerTile.x - 4, y: playerTile.y - 4 };
        }
        const delta = DIRECTION_DELTA[facing];
        return { x: playerTile.x + delta.x * 4, y: playerTile.y + delta.y * 4 };
      }
      case "blue": {
        const delta = DIRECTION_DELTA[facing];
        const twoAhead = { x: playerTile.x + delta.x * 2, y: playerTile.y + delta.y * 2 };
        const red = this.guardians.find((other) => other.id === "red");
        if (!red) return twoAhead;
        return { x: twoAhead.x + (twoAhead.x - red.tile.x), y: twoAhead.y + (twoAhead.y - red.tile.y) };
      }
      case "orange":
        return manhattan(guardian.tile, playerTile) > 8 ? guardian.patrolAnchor : playerTile;
    }
  }

  private chooseGuardDirection(guardian: GuardianRuntime, ignoreSmoke = false): Direction | null {
    // Count a diversion only when smoke actually cuts off the intended step.
    if (this.training && !ignoreSmoke && this.smokes.length) {
      const intended = this.chooseGuardDirection(guardian, true);
      if (intended && this.isSmokeTile(neighbor(guardian.tile, intended))) this.lessonEvents.add("smoke");
    }
    const target = this.guardTarget(guardian);
    const targetDistances = this.getFloorDistanceMapFrom(target);
    let options: Direction[] = [];
    for (const direction of ALL_DIRECTIONS) {
      const next = neighbor(guardian.tile, direction);
      if (!isFloor(this.level.grid, next)) continue;
      if (!ignoreSmoke && this.isSmokeTile(next)) continue;
      options.push(direction);
    }
    if (options.length === 0) return null;

    if (guardian.lastDir) {
      const withoutReverse = options.filter(
        (direction) => direction !== OPPOSITE_DIRECTION[guardian.lastDir as Direction],
      );
      if (withoutReverse.length > 0) options = withoutReverse;
    }

    let best: Direction = options[0] as Direction;
    let bestScore = Number.POSITIVE_INFINITY;
    for (const direction of options) {
      const next = neighbor(guardian.tile, direction);
      const bfsDistance = targetDistances ? distanceFromMap(targetDistances, next) : -1;
      const score = bfsDistance >= 0 ? bfsDistance : manhattan(next, target);
      if (score < bestScore) {
        bestScore = score;
        best = direction;
      }
    }
    return best;
  }

  private isSmokeTile(point: Point): boolean {
    return this.smokes.some((smoke) => smoke.endsAt > this._elapsed && pointsEqual(smoke.tile, point));
  }

  // ---------------------------------------------------------------------------
  // Catch / dolls / failure
  // ---------------------------------------------------------------------------

  private resolveCatches(): void {
    if (this._status !== "playing") return;
    if (this._elapsed < this.player.invulnerableUntil) return;
    for (const guardian of this.guardians) {
      if (guardian.condition === "respawn") continue;
      if (guardian.condition === "phase" || guardian.condition === "petrify" || guardian.condition === "chaos") {
        continue;
      }
      // normal and trap are both dangerous on contact
      if (pointsEqual(guardian.tile, this.player.tile)) {
        this.handleCatch();
        return;
      }
    }
  }

  private handleCatch(): void {
    if (this._status !== "playing") return;
    if (this._elapsed < this.player.invulnerableUntil) return;

    if (this.finalFrenzy) {
      this.failLevel();
      return;
    }
    if (this.player.dolls <= 0) {
      this.failLevel();
      return;
    }

    const destination = this.chooseDollDestination();
    if (!destination) {
      this.failLevel();
      return;
    }

    this.player.dolls -= 1;
    this.usedDoll = true;
    if (this.level.lesson?.gate === "doll" && !this.exitOpen) this.openExit();
    // using a doll resets the shatter chain
    this.shatterChainIndex = -1;
    this.lastShatterAt = Number.NEGATIVE_INFINITY;

    this.player.tile = { ...destination };
    this.player.moveDir = null;
    this.player.stepAcc = 0;
    this.player.bufferedDirection = null;
    this.player.invulnerableUntil = this._elapsed + INVULNERABLE_AFTER_DOLL_SECONDS;
    this.handlePlayerEnterTile();
  }

  private chooseDollDestination(): Point | null {
    const disabled = new Set<string>();
    disabled.add(pointKey(this.level.start));
    for (const altar of this.level.altars) disabled.add(pointKey(altar));
    for (const gate of this.level.exitGates) disabled.add(pointKey(gate));
    for (const p of this.level.rewardSpots ?? []) disabled.add(pointKey(p));
    if (this.keyTile) disabled.add(pointKey(this.keyTile));
    for (const gemKey of this.gems.keys()) disabled.add(gemKey);
    for (const standKey of this.itemStands.keys()) disabled.add(standKey);

    const activeGuards = this.guardians.filter((guardian) => guardian.condition !== "respawn");
    const guardDistanceMaps = activeGuards.map((guardian) => this.getFloorDistanceMapFrom(guardian.tile));
    const minGuardDistance = (point: Point): number => {
      let minimum = Number.POSITIVE_INFINITY;
      for (const map of guardDistanceMaps) {
        const distance = distanceFromMap(map, point);
        if (distance >= 0 && distance < minimum) minimum = distance;
      }
      return minimum;
    };

    const baseCandidates: Point[] = [];
    for (let y = 0; y < this.level.grid.length; y += 1) {
      const row = this.level.grid[y] ?? "";
      for (let x = 0; x < row.length; x += 1) {
        const point = { x, y };
        if (!isFloor(this.level.grid, point)) continue;
        if (disabled.has(pointKey(point))) continue;
        baseCandidates.push(point);
      }
    }
    const notNearGuards = baseCandidates.filter((point) => minGuardDistance(point) > 3);
    if (notNearGuards.length === 0) {
      // last-resort fallback: the floor tile farthest from every active guard
      let best = baseCandidates[0] ?? null;
      let bestDistance = -Infinity;
      for (const point of baseCandidates) {
        const distance = minGuardDistance(point);
        if (distance > bestDistance) {
          bestDistance = distance;
          best = point;
        }
      }
      return best;
    }

    for (const threshold of [6, 5, 4]) {
      const preferred = notNearGuards.filter((point) => minGuardDistance(point) >= threshold);
      if (preferred.length > 0) return this.dollRng.pick(preferred);
    }
    return this.dollRng.pick(notNearGuards);
  }

  // ---------------------------------------------------------------------------
  // Final frenzy / clear / fail / results
  // ---------------------------------------------------------------------------

  private openExit(): void {
    this.exitOpen = true;
    this.selectExitGate();
  }

  private triggerFinalFrenzy(): void {
    if (this.finalFrenzy) return;
    this.finalFrenzy = true;
    this.openExit();

    for (const guardian of this.guardians) {
      if (guardian.condition === "respawn") {
        if (this.difficultyConfig.clearsControlOnFrenzy) {
          this.respawnGuardian(guardian);
        }
        continue;
      }
      if (guardian.condition !== "normal") {
        if (this.difficultyConfig.clearsControlOnFrenzy) {
          guardian.condition = "normal";
          guardian.conditionEndsAt = 0;
          guardian.alertEndsAt = 0;
          guardian.moveDir = null;
          guardian.stepAcc = 0;
          guardian.behavior = "frenzy";
        }
        // Normal difficulty preserves the remaining abnormal duration; the
        // guard enters frenzy when that condition ends / it respawns.
        continue;
      }
      guardian.behavior = "frenzy";
      guardian.alertEndsAt = 0;
      guardian.moveDir = null;
      guardian.stepAcc = 0;
    }
  }

  private selectExitGate(): void {
    const distances = this.getFloorDistanceMapFrom(this.player.tile);
    const entries = this.level.exitGates
      .map((gate, index) => ({ gate, index, distance: distanceFromMap(distances, gate) }))
      .filter((entry) => entry.distance >= 0);
    if (entries.length === 0) {
      const fallbackIndex = 0;
      this.exitGateIndex = fallbackIndex;
      this.exitGate = { ...(this.level.exitGates[fallbackIndex] as Point) };
      return;
    }
    const sorted = [...entries].sort((a, b) => a.distance - b.distance);
    const median = sorted[Math.floor((sorted.length - 1) / 2)]?.distance ?? 0;
    const candidates = entries.filter((entry) => entry.distance >= median);
    const chosen = this.exitRng.pick(candidates.length > 0 ? candidates : entries);
    this.exitGateIndex = chosen.index;
    this.exitGate = { ...chosen.gate };
  }

  private clearLevel(): void {
    if (this._status !== "playing") return;
    this._status = "cleared";
    this.player.moveDir = null;
    this.player.stepAcc = 0;
    this.finalizeResult("cleared");
  }

  private failLevel(): void {
    if (this._status !== "playing") return;
    this._status = "failed";
    this.player.moveDir = null;
    this.player.stepAcc = 0;
    this.finalizeResult("failed");
  }

  private finalizeResult(status: "cleared" | "failed"): void {
    const baseScore = this.coinScore + this.gemScore + this.shatterScore + this.relicScore;
    let timeBonus = 0;
    let noDamageBonus = 0;
    if (status === "cleared" && this.difficulty === "challenge") {
      timeBonus =
        Math.max(0, this.level.baseParams.parTimeSeconds - this._elapsed) *
        CHALLENGE_TIME_BONUS_PER_SECOND;
      noDamageBonus = this.usedDoll ? 0 : CHALLENGE_NO_DAMAGE_BONUS;
    }
    const challengeScore = baseScore + timeBonus + noDamageBonus;
    const score = this.difficulty === "challenge" ? challengeScore : baseScore;
    const stars =
      status === "cleared" ? 1 + (this.usedDoll ? 0 : 1) + (this.killBeforeFrenzy ? 1 : 0) : 0;
    const relicObtained = this.relicAlreadyObtained || this.relicAcquiredThisRun;
    const border: Border = status === "failed" ? "none" : relicObtained ? "gold" : this.keyHeld ? "silver" : "none";

    this._result = {
      status,
      difficulty: this.difficulty,
      levelId: this.level.id,
      seed: this.seed,
      stars,
      border,
      score,
      challengeScore,
      elapsedSeconds: this._elapsed,
      coinScore: this.coinScore,
      gemScore: this.gemScore,
      shatterScore: this.shatterScore,
      relicScore: this.relicScore,
      timeBonus,
      noDamageBonus,
      remainingItems: cloneStacks(this.inventory),
      usedDoll: this.usedDoll,
      killBeforeFrenzy: this.killBeforeFrenzy,
      carriedKeyAtStart: this.carriedKeyAtStart,
      keyHeld: this.keyHeld,
      keyConsumed: this.keyConsumed,
      keyFoundThisRun: this.keyFoundThisRun,
      relicObtainedBeforeRun: this.relicAlreadyObtained,
      relicAcquiredThisRun: this.relicAcquiredThisRun,
      training: this.training,
    };
  }

  // ---------------------------------------------------------------------------
  // Geometry helpers
  // ---------------------------------------------------------------------------

  private computePlayerNoiseRadius(): number {
    if (!this.player.moveDir) return 0;
    const reduction =
      this._elapsed < this.player.lightFootUntil ? this.player.lightFootReduction : 0;
    return BASE_FOOTSTEP_RADIUS * (1 - reduction);
  }

  private getFloorDistanceMapFrom(origin: Point): number[][] {
    const key = pointKey(origin);
    const cached = this.floorDistCache.get(key);
    if (cached) return cached;
    const passable = (point: Point): boolean => isFloor(this.level.grid, point);
    const distances = bfsDistances(this.level.grid, origin, passable);
    this.floorDistCache.set(key, distances);
    return distances;
  }

  private getFloorDistanceBetween(a: Point, b: Point): number {
    return distanceFromMap(this.getFloorDistanceMapFrom(a), b);
  }

  // The following helper is kept for tests / debug tooling to inspect a
  // guardian's current target; it is not used by the movement loop directly.
  debugGuardTarget(guardian: GuardianRuntime): Point {
    return this.guardTarget(guardian);
  }

  debugIsPlayerWalkable(point: Point): boolean {
    return isFloor(this.level.grid, point);
  }

  debugIsFloor(point: Point): boolean {
    return inBounds(this.level.grid, point) && isFloor(this.level.grid, point);
  }
}
