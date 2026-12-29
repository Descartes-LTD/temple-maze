export type Direction = "up" | "down" | "left" | "right";

export interface Point {
  x: number;
  y: number;
}

export type Difficulty = "normal" | "hard" | "challenge";

export type GuardianId = "red" | "pink" | "blue" | "orange";

export type GuardianBehavior = "patrol" | "alert" | "hunt" | "frenzy";

export type GuardianCondition = "normal" | "trap" | "phase" | "petrify" | "chaos" | "respawn";

export type ItemType = "phase" | "trap" | "petrify" | "speed" | "lightFoot" | "smoke";

/** 0 crude, 1 common, 2 fine, 3 flawless, 4 perfect */
export type ItemGrade = 0 | 1 | 2 | 3 | 4;

export type Border = "none" | "silver" | "gold";

export type RunStatus = "playing" | "cleared" | "failed";

export interface ItemStack {
  type: ItemType;
  grade: ItemGrade;
  count: number;
}

export interface GemSpawn {
  x: number;
  y: number;
  grade: 0 | 1 | 2;
}

export interface LevelBaseParams {
  detectRange: number;
  chaseRange: number;
  /** Guard speed relative to the player's 2.25 tiles/s. */
  guardianSpeed: number;
  parTimeSeconds: number;
}

export interface LevelDefinition {
  id: string;
  levelNumber: 1 | 2 | 3 | 4 | 5;
  theme: string;
  nameKey: string;
  grid: string[];
  start: Point;
  altars: Point[];
  treasureSpots: Point[];
  hiddenWallCandidates: Point[];
  gemSpawns: GemSpawn[];
  itemCandidates: Point[];
  rewardSpots?: Point[];
  /** Small, authored lessons use explicit pickups and a single deterministic gate. */
  lesson?: {
    coins: Point[];
    gate: "collect" | "open" | "doll" | "none";
  };
  exitGates: Point[];
  baseParams: LevelBaseParams;
}

export interface RunResult {
  status: Extract<RunStatus, "cleared" | "failed">;
  difficulty: Difficulty;
  levelId: string;
  seed: number;
  stars: number;
  border: Border;
  score: number;
  challengeScore: number;
  elapsedSeconds: number;
  coinScore: number;
  gemScore: number;
  shatterScore: number;
  relicScore: number;
  timeBonus: number;
  noDamageBonus: number;
  remainingItems: ItemStack[];
  usedDoll: boolean;
  killBeforeFrenzy: boolean;
  carriedKeyAtStart: boolean;
  keyHeld: boolean;
  keyConsumed: boolean;
  keyFoundThisRun: boolean;
  relicObtainedBeforeRun: boolean;
  relicAcquiredThisRun: boolean;
  training: boolean;
}

export interface RunOptions {
  difficulty: Difficulty;
  seed: number;
  carriedKey?: boolean;
  relicAlreadyObtained?: boolean;
  initialItems?: ItemStack[];
  training?: boolean;
}
