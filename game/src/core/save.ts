/**
 * Versioned local persistence for the campaign.
 *
 * Schema history: v2 stored a bare ProgressData; v3 adds loadout, settings,
 * active expedition and challenge equipment snapshots. Corruption handling is
 * deliberately conservative: back up the bad primary, fall back to the
 * `.last-good` mirror, never overwrite a newer schema and stop writing if
 * another tab changed the primary or storage cannot be written.
 */
import { DIFFICULTY_CONFIG, getMaxGradeFor, getStackLimit, ITEM_TYPES, TRAINING_TRIAL_COUNT } from "./config";
import { defaultProgress, getLevelRecord, type ProgressData } from "./progress";
import { modes, numberOf, temples, type Temple } from "../data/levels/campaign";
import type { Difficulty, Direction, GuardianId, ItemStack, ItemType } from "./types";
import type { SupportedLanguage } from "../i18n";

export const SAVE_KEY = "temple-maze.save";
export type Command =
  | ["press" | "release", Direction]
  | ["cast", number, GuardianId | null]
  | ["drop", number]
  | ["hammer"];
export interface Checkpoint {
  rules: string;
  seed: number;
  items: ItemStack[];
  step: number;
  commands: [number, Command][];
}
export interface Equipment {
  items: ItemStack[];
  carriedKey: boolean;
  relicAlreadyObtained: boolean;
}
export interface Save {
  version: 3;
  progress: ProgressData;
  language: SupportedLanguage;
  mode: Difficulty;
  temple: Temple;
  locker: ItemStack[];
  pack: ItemStack[];
  discovered: ItemType[];
  active: Checkpoint | null;
  bestEquipment: Record<string, Equipment>;
}

export function freshSave(): Save {
  return {
    version: 3,
    progress: defaultProgress(),
    language: "en",
    mode: "normal",
    temple: "qin",
    locker: [],
    pack: [],
    discovered: [],
    active: null,
    bestEquipment: {},
  };
}

export function unlocked(progress: ProgressData, mode: Difficulty, id: Temple) {
  const required = mode === "normal" ? temples.slice(0, numberOf(id) - 1) : temples;
  return required.every((t) => getLevelRecord(progress, "normal", t).bestStars > 0);
}

function stacksValid(items: ItemStack[]) {
  return (
    Array.isArray(items) &&
    items.every(
      (s) =>
        s &&
        ITEM_TYPES.includes(s.type) &&
        Number.isInteger(s.grade) &&
        s.grade >= 0 &&
        s.grade <= 4 &&
        Number.isInteger(s.count) &&
        s.count > 0 &&
        s.count <= getStackLimit(s.grade),
    )
  );
}
export function canPack(s: Save, items: ItemStack[]) {
  return (
    stacksValid(items) &&
    items.length <= DIFFICULTY_CONFIG[s.mode].itemSlots &&
    items.every((item) => item.grade <= getMaxGradeFor(s.mode, numberOf(s.temple)))
  );
}

const natural = (v: number) => Number.isSafeInteger(v) && v >= 0;
function validCommand(c: Command): boolean {
  if (!Array.isArray(c)) return false;
  switch (c[0]) {
    case "press":
    case "release":
      return ["up", "down", "left", "right"].includes(c[1]);
    case "drop":
      return natural(c[1]) && c[1] < 5;
    case "cast":
      return natural(c[1]) && c[1] < 5 && (c[2] === null || ["red", "blue", "pink", "orange"].includes(c[2]));
    case "hammer":
      return true;
    default:
      return false;
  }
}

function validateProgress(s: Save) {
  const p = s.progress;
  const dict = (v: unknown) => v !== null && typeof v === "object" && !Array.isArray(v);
  if (
    p.version !== 2 ||
    !dict(p.records) ||
    !dict(p.challengeScores) ||
    !Array.isArray(p.trainingCompleted) ||
    p.trainingCompleted.some((v) => typeof v !== "boolean") ||
    !Object.values(p.records).every(
      (r) =>
        natural(r.bestStars) &&
        r.bestStars <= 3 &&
        ["none", "silver", "gold"].includes(r.border) &&
        typeof r.keyStored === "boolean" &&
        typeof r.relicObtained === "boolean" &&
        Number.isFinite(r.bestScore) &&
        r.bestScore >= 0,
    ) ||
    !Object.values(p.challengeScores).every((n) => Number.isFinite(n) && n >= 0) ||
    !dict(s.bestEquipment) ||
    !Object.values(s.bestEquipment).every(
      (e) =>
        stacksValid(e.items) &&
        typeof e.carriedKey === "boolean" &&
        typeof e.relicAlreadyObtained === "boolean",
    ) ||
    !["en", "zh-CN"].includes(s.language) ||
    !modes.includes(s.mode) ||
    !temples.includes(s.temple) ||
    !unlocked(p, s.mode, s.temple) ||
    !stacksValid(s.locker) ||
    !canPack(s, s.pack) ||
    !Array.isArray(s.discovered) ||
    !s.discovered.every((i) => ITEM_TYPES.includes(i))
  )
    throw Error("invalid save");
}

function validateCheckpoint(s: Save) {
  const a = s.active;
  if (
    a !== null &&
    (s.pack.length ||
      !canPack(s, a.items) ||
      typeof a.rules !== "string" ||
      !natural(a.seed) ||
      a.seed > 0xffffffff ||
      !natural(a.step) ||
      !Array.isArray(a.commands) ||
      !a.commands.every(
        ([step, c], i) =>
          natural(step) && step <= a.step && (!i || step >= a.commands[i - 1][0]) && validCommand(c),
      ))
  )
    throw Error("invalid checkpoint");
}

function decode(parsed: Save | (ProgressData & { version: 2 })) {
  // P0.5 stored bare ProgressData v2 without a locker or preferences.
  const legacy = parsed.version === 2;
  const save: Save = legacy ? { ...freshSave(), progress: parsed } : parsed;
  if (save.version !== 3) throw Error("invalid version");
  validateProgress(save);
  const marks = save.progress.trainingCompleted;
  save.progress.trainingCompleted = Array.from({ length: TRAINING_TRIAL_COUNT }, (_, i) => marks[i] ?? false);
  return { save, legacy };
}

const mirrorKey = SAVE_KEY + ".last-good";
type Backend = Pick<Storage, "getItem" | "setItem">;
/**
 * In-memory view of `temple-maze.save` plus safe write-back. All reads after
 * boot go through `data`; `write()` compares the stored primary with the last
 * string this instance wrote so stale tabs cannot silently overwrite progress.
 */
export class SaveStore {
  data = freshSave();
  readonly firstLaunch: boolean = false;
  warning: "temporary" | "recovered" | "restored" | "newer" | "changed" | null = null;
  private backend?: Backend;
  private previous: string | null = null;

  constructor(backend?: Backend) {
    try {
      this.backend = backend ?? window.localStorage;
      this.previous = this.backend.getItem(SAVE_KEY);
    } catch {
      this.backend = undefined;
      this.warning = "temporary";
      return;
    }
    if (this.previous === null) {
      this.firstLaunch = true;
      this.write();
      return;
    }
    try {
      const parsed = JSON.parse(this.previous);
      if (parsed.version > 3) {
        this.backend = undefined;
        this.warning = "newer";
        return;
      }
      const { save, legacy } = decode(parsed);
      this.data = save;
      try {
        validateCheckpoint(save);
      } catch {
        // Preserve unrelated clears and the initial loadout even if storage is full.
        if (!save.pack.length && save.active && canPack(save, save.active.items))
          save.pack = save.active.items;
        save.active = null;
        this.repair("recovered");
        return;
      }
      if (legacy) this.write();
      else this.mirror(this.previous);
    } catch {
      try {
        const raw = this.backend!.getItem(mirrorKey);
        if (raw) {
          const { save } = decode(JSON.parse(raw));
          validateCheckpoint(save);
          this.data = save;
          this.repair("recovered");
          return;
        }
      } catch {
        /* The mirror may be corrupt or unavailable. */
      }
      this.repair("restored");
    }
  }

  private repair(warning: "recovered" | "restored") {
    try {
      this.backend!.setItem(SAVE_KEY + ".backup." + Date.now(), this.previous!);
    } catch {
      // Never overwrite the original if it cannot be backed up.
      this.backend = undefined;
      this.warning = "temporary";
      return;
    }
    this.warning = warning;
    this.write();
  }

  private mirror(raw: string) {
    try {
      this.backend!.setItem(mirrorKey, raw);
    } catch {
      /* A mirror is optional if storage is full. */
    }
  }

  write() {
    if (!this.backend) return;
    try {
      if (this.backend.getItem(SAVE_KEY) !== this.previous) {
        this.warning = "changed";
        this.backend = undefined;
        return;
      }
      const raw = JSON.stringify(this.data);
      if (raw === this.previous) return;
      this.backend.setItem(SAVE_KEY, raw);
      this.previous = raw;
      this.mirror(raw);
    } catch {
      this.warning = "temporary";
    }
  }
}
