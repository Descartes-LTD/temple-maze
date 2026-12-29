/**
 * Central gameplay tuning. Runtime code should read these values instead of
 * hard-coding numbers; the rule version that invalidates challenge records is
 * `CHALLENGE_RULES_VERSION` in `progress.ts`.
 */
import type {
  Difficulty,
  GuardianId,
  ItemGrade,
  ItemStack,
  ItemType,
} from "./types";

export const TILE_SIZE_METERS = 2;
export const LOGIC_HZ = 60;
export const BASE_PLAYER_SPEED_TILES = 2.25; // 4.5 m/s at a 2 m tile
/** Footstep propagation while moving, in BFS tiles; 0 while standing still. */
export const BASE_FOOTSTEP_RADIUS = 2;
export const FRENZY_SPEED_MUL = 1.15;
export const ALERT_SECONDS = 0.4;
export const INPUT_BUFFER_SECONDS = 0.3;
export const DOLL_COUNT = 2;
export const INVULNERABLE_AFTER_DOLL_SECONDS = 1.5;
export const SHATTER_CHAIN_WINDOW_SECONDS = 8;
export const SHATTER_BASE_SCORE = 200;
export const HAMMER_COOLDOWN_SECONDS = 0.8;
export const HAMMER_LOCK_SECONDS = 0.35;
export const RELIC_SCORE = 1000;
export const RELIC_CHAOS_SECONDS = 6.0;
export const TRAP_GROUND_LIFETIME_SECONDS = 15;
export const COIN_VALUE = 10;
export const GEM_VALUES = [50, 150, 400] as const;
export const CHALLENGE_GEM_MULTIPLIER = 3;
export const CHALLENGE_NO_DAMAGE_BONUS = 1000;
export const CHALLENGE_TIME_BONUS_PER_SECOND = 10;
export const TRAINING_TRIAL_COUNT = 8;

export interface DifficultyConfig {
  labelKey: string;
  detectMul: number;
  chaseMul: number;
  speedMul: number;
  /** Control resistance R: duration * (1 - R) for guard control conditions. */
  controlResistance: number;
  itemSlots: number;
  respawnSeconds: number;
  /** Hard/Challenge clear abnormal states at the final-frenzy trigger. */
  clearsControlOnFrenzy: boolean;
}

export const DIFFICULTY_CONFIG: Record<Difficulty, DifficultyConfig> = {
  normal: {
    labelKey: "difficulty.normal",
    detectMul: 1,
    chaseMul: 1,
    speedMul: 1,
    controlResistance: 0,
    itemSlots: 5,
    respawnSeconds: 6,
    clearsControlOnFrenzy: false,
  },
  hard: {
    labelKey: "difficulty.hard",
    detectMul: 1.2,
    chaseMul: 1.25,
    speedMul: 1.1,
    controlResistance: 0.2,
    itemSlots: 3,
    respawnSeconds: 4.5,
    clearsControlOnFrenzy: true,
  },
  challenge: {
    labelKey: "difficulty.challenge",
    detectMul: 1.35,
    chaseMul: 1.5,
    speedMul: 1.2,
    controlResistance: 0.35,
    itemSlots: 2,
    respawnSeconds: 3.5,
    clearsControlOnFrenzy: true,
  },
};

export const ITEM_TYPES: readonly ItemType[] = [
  "phase",
  "trap",
  "petrify",
  "speed",
  "lightFoot",
  "smoke",
];

export const CONTROL_ITEM_TYPES: readonly ItemType[] = ["phase", "trap", "petrify"];

export const GRADE_STACK_LIMITS: readonly number[] = [6, 4, 3, 2, 1];

export const ITEM_NAME_KEYS: Record<ItemType, string> = {
  phase: "item.phase.name",
  trap: "item.trap.name",
  petrify: "item.petrify.name",
  speed: "item.speed.name",
  lightFoot: "item.lightFoot.name",
  smoke: "item.smoke.name",
};

export const ITEM_DESC_KEYS: Record<ItemType, string> = {
  phase: "item.phase.desc",
  trap: "item.trap.desc",
  petrify: "item.petrify.desc",
  speed: "item.speed.desc",
  lightFoot: "item.lightFoot.desc",
  smoke: "item.smoke.desc",
};

export const GRADE_KEYS: readonly string[] = [
  "grade.crude",
  "grade.common",
  "grade.fine",
  "grade.flawless",
  "grade.perfect",
];

export const GUARDIAN_IDS: readonly GuardianId[] = ["red", "pink", "blue", "orange"];

export const GUARDIAN_CONFIG: Record<
  GuardianId,
  { nameKey: string; shortKey: string; color: string; corner: "topLeft" | "topRight" | "bottomLeft" | "bottomRight" }
> = {
  red: { nameKey: "guardian.red.name", shortKey: "guardian.red.short", color: "#e53935", corner: "topRight" },
  pink: { nameKey: "guardian.pink.name", shortKey: "guardian.pink.short", color: "#f48fb1", corner: "topLeft" },
  blue: { nameKey: "guardian.blue.name", shortKey: "guardian.blue.short", color: "#3f8cff", corner: "bottomRight" },
  orange: { nameKey: "guardian.orange.name", shortKey: "guardian.orange.short", color: "#ffa726", corner: "bottomLeft" },
};

/** Base control durations by item and grade (seconds, before R and final-frenzy doubling). */
export const CONTROL_DURATIONS: Record<"phase" | "trap" | "petrify", readonly number[]> = {
  phase: [3.0, 4.0, 5.0, 6.5, 8.0],
  trap: [3.0, 3.8, 4.6, 5.8, 7.0],
  petrify: [4.0, 4.8, 5.6, 6.8, 8.0],
};

export const SPEED_BONUS: readonly number[] = [0.1, 0.15, 0.2, 0.26, 0.32];
export const SPEED_DURATION: readonly number[] = [4, 5, 6.5, 8, 10];
export const LIGHT_FOOT_REDUCTION: readonly number[] = [0.5, 0.65, 0.8, 0.9, 1];
export const LIGHT_FOOT_DURATION: readonly number[] = [5, 6, 8, 10, 12];
export const SMOKE_DURATION: readonly number[] = [3, 4.5, 6, 7.5, 9];

export const ITEM_STAND_COUNT: Record<Difficulty, number> = {
  normal: 8,
  hard: 6,
  challenge: 4,
};

/** Maximum item grade for each difficulty by level number (index 0 = level 1). */
export const MAX_GRADE_BY_LEVEL: Record<Difficulty, readonly number[]> = {
  normal: [1, 2, 2, 2, 2],
  hard: [2, 2, 3, 3, 4],
  challenge: [4, 4, 4, 4, 4],
};

/** Item-stand grade weights in percent for each difficulty and level. */
export const GRADE_WEIGHTS: Record<Difficulty, readonly (readonly number[])[]> = {
  normal: [
    [70, 30, 0, 0, 0],
    [45, 40, 15, 0, 0],
    [30, 42, 28, 0, 0],
    [15, 45, 40, 0, 0],
    [5, 40, 55, 0, 0],
  ],
  hard: [
    [0, 70, 30, 0, 0],
    [0, 55, 45, 0, 0],
    [0, 30, 55, 15, 0],
    [0, 15, 50, 35, 0],
    [0, 10, 33, 55, 2],
  ],
  challenge: [
    [0, 0, 65, 30, 5],
    [0, 0, 55, 37, 8],
    [0, 0, 45, 43, 12],
    [0, 0, 32, 48, 20],
    [0, 0, 20, 50, 30],
  ],
};

export function getMaxGradeFor(difficulty: Difficulty, levelNumber: number): ItemGrade {
  const index = Math.max(0, Math.min(4, levelNumber - 1));
  const grade = MAX_GRADE_BY_LEVEL[difficulty][index] ?? 0;
  return Math.max(0, Math.min(4, grade)) as ItemGrade;
}

export function getGradeWeightsFor(difficulty: Difficulty, levelNumber: number): readonly number[] {
  const index = Math.max(0, Math.min(4, levelNumber - 1));
  return GRADE_WEIGHTS[difficulty][index] ?? [0, 0, 0, 0, 100];
}

export function getStackLimit(grade: ItemGrade): number {
  return GRADE_STACK_LIMITS[grade] ?? 1;
}

export function cloneStack(stack: ItemStack): ItemStack {
  return { type: stack.type, grade: stack.grade, count: stack.count };
}

/**
 * Every run chooses a fresh seed. Normal/Hard keep their curated fixed map and
 * use the seed for run state; Challenge also generates a large random maze from
 * this seed. The UI shows the seed and can retry it for an identical run.
 * The random source is injectable for deterministic tests.
 */
export function pickRunSeed(randomFloat: () => number = Math.random): number {
  return Math.floor(randomFloat() * 0xffffffff) >>> 0;
}
