/**
 * Pure Trial Court view models (no HTML). Used by the Pixi HUD renderer and
 * by TempleApp when it builds the HUD state snapshot.
 */
import { GRADE_KEYS, GRADE_STACK_LIMITS, ITEM_NAME_KEYS } from "../core/config";
import type { TrainingSession } from "../core/training";
import { trials } from "../data/levels/training";
import { getLanguage, t } from "../i18n";
import type { LessonHudState, TrainingModalState } from "./pixi/hudTypes";

const tr = (key: string, opts?: Record<string, unknown>) => t("training." + key, opts);
const number = (n: number) => String(n + 1).padStart(2, "0");

function goal(s: TrainingSession) {
  const g = s.game;
  if ((s.trial === "walk" && g.exitOpen) || (s.trial === "doll" && g.usedDoll)) return tr("gate");
  if (s.trial === "escape" && g.exitOpen) return tr("sprint");
  if (s.trial === "relic" && g.relicAcquiredThisRun) return tr("chaos");
  if (s.trial === "relic" && g.keyHeld) return tr("touch");
  if (s.trial === "hammer" && g.shatterScore) {
    return tr("respawn", { n: Math.max(0, Math.ceil(g.guardians[0].respawnAt - g.elapsedSeconds)) });
  }
  if (s.trial === "hammer" && g.guardians[0].condition === "petrify") return tr("smash");
  if (s.trial === "tools" && g.traps.length) return tr("stepBack");
  if (s.trial === "tools" && g.smokes.length) return tr("wait");
  return tr(s.trial + ".goals." + s.stage);
}

export function lessonHudState(s: TrainingSession): LessonHudState {
  const g = s.game;
  const name = tr(s.trial + ".name");
  const progress = s.stages > 1 ? ` · ${s.stage + 1}/${s.stages}` : "";
  const n = trials.indexOf(s.trial);
  let detail: string | undefined;
  let relicSlot = false;
  let relicOwned = false;
  if (s.trial === "relic") {
    relicSlot = true;
    relicOwned = g.relicAcquiredThisRun;
  } else if (s.trial === "walk") {
    detail = `${t("debug.coins")} ${g.totalCoins - g.coins.size}/${g.totalCoins} · ${t("debug.gems")} ${g.level.gemSpawns.length - g.remainingGems}/${g.level.gemSpawns.length}`;
  } else if (s.trial === "doll") {
    detail = `${t("debug.dolls")} × ${g.player.dolls}${g.player.invulnerableUntil > g.elapsedSeconds ? " · " + tr("immune") : ""}`;
  } else if (s.trial === "quiet") {
    detail = tr("noise", { n: +g.playerNoiseRadius.toFixed(1) });
  }
  return {
    caption: tr("unranked"),
    title: `${number(n)} · ${name}${progress}`,
    goal: goal(s),
    detail,
    relicSlot,
    relicOwned,
    buttons: [
      { action: "reset", label: "↻ " + tr("reset") },
      { action: "court", label: tr("leave") },
    ],
  };
}

export function lessonMenuState(s: TrainingSession, intro: boolean, audio: boolean): TrainingModalState {
  const finished = s.state === "complete";
  const checkpoint = s.state === "checkpoint";
  const id = s.trial;
  const caption = finished
    ? tr("review")
    : checkpoint
      ? tr("passed")
      : intro
        ? tr("unranked")
        : t("debug.paused");
  const lines = finished
    ? [0, 1, 2].map((i) => tr(id + ".review." + i))
    : [
        tr(id + ".goals." + (checkpoint ? s.stage + 1 : s.stage)),
        tr(id + ".hints." + (checkpoint ? s.stage + 1 : s.stage)),
      ];
  const steps =
    s.stages > 1
      ? Array.from({ length: s.stages }, (_, i) => ({
          text: `${i + 1} ${tr(id + ".steps." + i)}`,
          checked: i < s.stage || (i === s.stage && (checkpoint || finished)),
        }))
      : undefined;
  const primary = finished
    ? { action: "court", label: tr("back") }
    : checkpoint
      ? { action: "next", label: tr("next") }
      : { action: "start", label: intro ? tr("start") : t("scene.resume") };
  return {
    kind: "lesson",
    caption,
    title: `${finished ? "✓ " : number(trials.indexOf(id)) + " · "}${tr(id + ".name")}`,
    steps,
    lines,
    buttons: [
      primary,
      { action: "replay", label: tr("replay") },
      finished ? { action: "home", label: t("hub.back") } : { action: "court", label: tr("skip") },
      { action: "language", label: getLanguage() === "en" ? "简体中文" : "English" },
      { action: "sound", label: t(audio ? "scene.soundOn" : "scene.soundOff") },
    ],
  };
}

export function practiceBenchState(s: TrainingSession): TrainingModalState {
  const step = s.benchStep;
  const count = s.locker[0]?.count ?? 0;
  return {
    kind: "bench",
    caption: tr("unranked"),
    title: tr("bench"),
    lines: [tr("benchHelp"), tr("capacity")],
    limits: GRADE_STACK_LIMITS.map((n, i) => `${t(GRADE_KEYS[i])} ×${n}`),
    items: [
      `${t("hub.locker")} · ${t(ITEM_NAME_KEYS.speed)} ${count}/6${step >= 2 ? " + Ⅱ × 1" : ""}`,
      `${t("hub.pack")} ${s.pack.length}/5 · ${t("hub.max", { grade: t(GRADE_KEYS[1]) })}`,
    ],
    buttons: [
      { action: "practice", label: tr("actions." + step) },
      { action: "reset", label: tr("reset") },
      { action: "court", label: tr("skip") },
    ],
  };
}
