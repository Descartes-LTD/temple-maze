/** State contracts passed from TempleApp to the Pixi HUD renderer. */
import type { Direction } from "../../core/types";

export type HudMenuItem = { id: string; label: string; style?: "primary" | "secondary" };
export type HudMenuState = {
  caption: string;
  heading: string;
  summary: string;
  warning: string;
  lines: string[];
  buttons: HudMenuItem[];
};
export type UiButtonState = { action: string; label: string };
export type LessonHudState = {
  caption: string;
  title: string;
  goal: string;
  detail?: string;
  relicSlot?: boolean;
  relicOwned?: boolean;
  buttons: UiButtonState[];
};
export type TrainingStep = { text: string; checked: boolean };
export type TrainingModalState = {
  kind: "lesson" | "bench";
  caption: string;
  title: string;
  steps?: TrainingStep[];
  lines: string[];
  limits?: string[];
  items?: string[];
  buttons: UiButtonState[];
};
export type HudSlotState = {
  icon: string;
  label: string;
  count: string;
  grade: string;
  gradeNum: number;
  disabled: boolean;
};
export type HudConfirmState = { text: string; yes: string; no: string };
export type HudState = {
  score: string;
  coins: string;
  gems: string;
  relicWorld: string;
  dolls: number;
  totalDolls: number;
  place: string;
  objective: string;
  effects: string;
  mode: string;
  clock: string;
  seed: string;
  mapLegend: string;
  trainingMode: boolean;
  trainingTrial: string;
  mapExpanded: boolean;
  theme: string;
  slots: HudSlotState[];
  hammer: { disabled: boolean; cooldown: string; ready: boolean };
  pressedDir?: Direction;
  toast: { visible: boolean; text: string };
  countdown: { visible: boolean; digit: string; progress: number };
  menu: HudMenuState | null;
  lesson: LessonHudState | null;
  trainingModal: TrainingModalState | null;
  confirm: HudConfirmState | null;
  graphicsLost: boolean;
};
