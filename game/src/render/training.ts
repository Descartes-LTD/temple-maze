/**
 * Stateless markup helpers for the Trial Court hub, lesson HUD and temporary
 * practice bench. All text goes through i18n keys; state lives in
 * TrainingSession / TempleApp.
 */
import "./training.css";
import { relicArt } from "./procedural/relics";
import { GRADE_KEYS, GRADE_STACK_LIMITS } from "../core/config";
import type { TrainingSession } from "../core/training";
import { trials } from "../data/levels/training";
import { getLanguage, t } from "../i18n";
import { icon } from "./ui";

const tr = (key: string, opts?: Record<string, unknown>) => t("training." + key, opts);
const symbols = ["coin", "lightFoot", "doll", "trap", "hammer", "speed", "key", "gem"];
const number = (n: number) => String(n + 1).padStart(2, "0");

export function court(marks: boolean[]) {
  const done = marks.filter(Boolean).length;
  const next = trials.find((_, i) => !marks[i]);
  return `<div class="head"><h2>${t("hub.training")}</h2><span>${tr("progress", { done })}</span></div>
    <p>${tr(next ? "choose" : "ready")}</p>
    <section class="court">
      <div class="portal">
        <svg viewBox="0 0 260 220" aria-hidden="true">
          <defs><pattern id="tiles" width="20" height="20" patternUnits="userSpaceOnUse">
            <rect x="1" y="1" width="18" height="18" rx="2" fill="#ba905b" opacity=".14"/>
          </pattern></defs>
          <path d="M20 0H240V20H260V200H240V220H20V200H0V20H20Z" fill="url(#tiles)"/>
          <g transform="translate(130 110)" fill="none" stroke="currentColor">
            <circle r="86" stroke-dasharray="2 6"/><circle r="72" fill="#09242a"/>
            <path d="M0-100 100 0 0 100-100 0Z" opacity=".55"/>
            ${trials.map((_, i) => `<path transform="rotate(${45 * i})" d="M0-70 9-53 0-42-9-53Z" fill="${marks[i] ? "#74f8cf" : "#735433"}"/>`).join("")}
            <circle r="35" fill="#15403e" stroke="#7bf4d8"/>
          </g>
          <text x="130" y="117" text-anchor="middle" font-size="22" fill="#ffdfa0">${done}/8</text>
        </svg>
        ${next ? `<button data-trial="${next}">${tr("suggest", { n: number(trials.indexOf(next)) })} ›</button>` : `<button data-page="route">${t("hub.back")} ›</button>`}
      </div>
      ${trials
        .map(
          (id, i) => `<button data-trial="${id}" class="tablet ${marks[i] ? "finished" : ""}">
        ${icon(symbols[i])}<span><small>${number(i)} ${marks[i] ? "✓ " + tr("done") : ""}</small>
        <strong>${tr(id + ".name")}</strong></span><b>›</b></button>`,
        )
        .join("")}
    </section>
    <p>${tr("safe")}</p>`;
}

export const trainingMarkup = `<div id="lesson" hidden></div>
  <section id="lesson-menu" hidden></section>
  <section id="bench" hidden></section>`;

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

export function lessonHud(s: TrainingSession) {
  const g = s.game;
  const name = tr(s.trial + ".name");
  const progress = s.stages > 1 ? ` · ${s.stage + 1}/${s.stages}` : "";
  const n = trials.indexOf(s.trial);
  let detail = "";
  if (s.trial === "relic")
    detail = `<div class="relic-slot" role="img" aria-label="${t(g.relicAcquiredThisRun ? "debug.relicObtained" : "debug.relicNotObtained")}">${g.relicAcquiredThisRun ? relicArt("training") : ""}</div>`;
  if (s.trial === "walk")
    detail = `${icon("coin")} ${g.totalCoins - g.coins.size}/${g.totalCoins} ${icon("gem")} ${g.level.gemSpawns.length - g.remainingGems}/${g.level.gemSpawns.length}`;
  if (s.trial === "doll")
    detail = `${icon("doll")} × ${g.player.dolls} ${g.player.invulnerableUntil > g.elapsedSeconds ? tr("immune") : ""}`;
  if (s.trial === "quiet") detail = tr("noise", { n: +g.playerNoiseRadius.toFixed(1) });
  return `<div><small>${tr("unranked")}</small><strong>${number(n)} · ${name}${progress}</strong>
    <span>${goal(s)}</span><div class="detail">${detail}</div></div>
    <div class="lesson-buttons"><button data-action="reset">↻ ${tr("reset")}</button>
    <button data-action="court">${tr("leave")}</button></div>`;
}

export function lessonMenu(s: TrainingSession, intro: boolean, audio: boolean) {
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
  const button = (action: string, label: string) => `<button data-action="${action}">${label}</button>`;
  const primary = finished
    ? button("court", tr("back"))
    : checkpoint
      ? button("next", tr("next"))
      : button("start", intro ? tr("start") : t("scene.resume"));
  const lines = finished
    ? [0, 1, 2].map((i) => tr(id + ".review." + i))
    : [
        tr(id + ".goals." + (checkpoint ? s.stage + 1 : s.stage)),
        tr(id + ".hints." + (checkpoint ? s.stage + 1 : s.stage)),
      ];
  return `<div class="pane glass" role="dialog" aria-labelledby="lesson-title">
    <small>${caption}</small>
    <h2 id="lesson-title">${finished ? "✓ " : number(trials.indexOf(id)) + " · "}${tr(id + ".name")}</h2>
    ${
      s.stages > 1
        ? `<div class="steps">${Array.from(
            { length: s.stages },
            (_, i) =>
              `<span class="${i < s.stage || (i === s.stage && (checkpoint || finished)) ? "checked" : ""}">${i + 1} ${tr(id + ".steps." + i)}</span>`,
          ).join("")}</div>`
        : ""
    }
    ${lines.map((line) => `<p>${line}</p>`).join("")}
    ${primary}
    <div class="pair">${button("replay", tr("replay"))}${finished ? button("home", t("hub.back")) : button("court", tr("skip"))}</div>
    <div class="pair">${button("language", getLanguage() === "en" ? "简体中文" : "English")}${button("sound", t(audio ? "scene.soundOn" : "scene.soundOff"))}</div>
  </div>`;
}

export function practiceBench(s: TrainingSession) {
  const step = s.benchStep;
  const count = s.locker[0]?.count ?? 0;
  return `<div class="sheet">
    <small>${tr("unranked")}</small><h2>${tr("bench")}</h2>
    <p>${tr("benchHelp")}</p>
    <div class="limits">${GRADE_STACK_LIMITS.map((n, i) => `<div>${t(GRADE_KEYS[i])}<strong>×${n}</strong></div>`).join("")}</div>
    <div class="bench-items"><span>${t("hub.locker")}</span>${icon("speed")} Ⅰ · ${count}/6 ${step >= 2 ? " + Ⅱ × 1" : ""}</div>
    <div class="bench-items"><span>${t("hub.pack")}</span>${s.pack.length}/5 · ${t("hub.max", { grade: t(GRADE_KEYS[1]) })}</div>
    <p>${tr("capacity")}</p>
    <button data-action="practice">${tr("actions." + step)}</button>
    <div class="pair"><button data-action="reset">${tr("reset")}</button><button data-action="court">${tr("skip")}</button></div>
  </div>`;
}
