/**
 * DOM-rendered hub (Sanctuary / 庇护所): route selection, workshop, codex,
 * challenge history, settings and Trial Court entry. It reads and writes only
 * through Campaign/SaveStore callbacks; it does not run the rules engine.
 */
import "./sanctuary.css";
import { Preferences, guardSymbols } from "./preferences";
import { relicArt } from "./procedural/relics";
import { monument } from "./procedural/illustrations";
import { styles, uniforms } from "./procedural/themes";
import { court } from "./training";
import { trials, type Trial } from "../data/levels/training";
import {
  GUARDIAN_CONFIG,
  GUARDIAN_IDS,
  GRADE_KEYS,
  ITEM_TYPES,
  ITEM_NAME_KEYS,
  ITEM_DESC_KEYS,
} from "../core/config";
import { countItems, totalItemCount } from "../core/inventory";
import { CHALLENGE_RULES_VERSION, getChallengeBestScore, getLevelRecord } from "../core/progress";
import { unlocked } from "../core/save";
import type { Campaign } from "../core/campaign";
import type { Difficulty, GuardianId, ItemStack, RunResult } from "../core/types";
import { mapSize, modes, numberOf, temples, type Temple, parameters } from "../data/levels/campaign";
import { t, getLanguage } from "../i18n";
import type { Soundscape } from "./procedural/audio";
import { icon } from "./ui";

const pages = ["route", "training", "workshop", "codex", "history", "settings"] as const;
type Page = (typeof pages)[number];
const h = (key: string, values?: Record<string, unknown>) => t("hub." + key, values);
const modeName = (mode: Difficulty) => t("difficulty." + mode);
const title = (id: Temple) => t("temple." + id);
const grade = (g: number) => t(GRADE_KEYS[g]);
const itemName = (s: ItemStack) => grade(s.grade) + " · " + t(ITEM_NAME_KEYS[s.type]);
const starRow = (n: number) => "★".repeat(n) + "☆".repeat(3 - n);
const itemLabel = (s: ItemStack) => `${itemName(s)} ×${s.count}`;
const language = () => (getLanguage() === "en" ? "简体中文" : "English");

/** One page at a time; callbacks are supplied by TempleApp on boot. */
export class Sanctuary {
  private page: Page = "route";
  private recommend = false;
  private guide?: Temple;
  private panel = document.createElement("section");
  private recipes: ItemStack[] = [];
  get open() {
    return !this.panel.hidden;
  }

  constructor(
    private c: Campaign,
    private depart: (seed?: number) => void,
    private changeLanguage: () => void,
    private train: (trial: Trial) => void,
    private audio: Soundscape,
    private preferences: Preferences,
    private portrait: (temple: Temple, role: GuardianId) => string,
  ) {
    this.recommend = c.store.firstLaunch;
    this.panel.id = "sanctuary";
    this.panel.hidden = true;
    document.body.append(this.panel);
    this.panel.oninput = (e) => {
      if (e.target instanceof HTMLInputElement) {
        this.preferences.update(e.target);
        this.audio.applyVolumes();
      }
    };
    this.panel.onclick = (e) => {
      const btn = (e.target as Element).closest<HTMLButtonElement>("button");
      if (!btn || btn.disabled) return;
      const d = btn.dataset;
      const s = c.data;
      let note = "";
      if (btn.id === "hub-sound") {
        this.audio.toggle();
        btn.ariaPressed = String(this.audio.enabled);
        btn.textContent = t(this.audio.enabled ? "scene.soundOn" : "scene.soundOff");
        return;
      }
      if (d.guide) {
        this.guide = d.guide as Temple;
        const scroll = this.panel.scrollTop;
        this.show();
        this.panel.scrollTop = scroll;
        this.panel
          .querySelector<HTMLButtonElement>('[data-guide="' + this.guide + '"]')
          ?.focus({ preventScroll: true });
        return;
      }
      if (d.page) {
        this.guide = undefined;
        this.page = d.page as Page;
        this.recommend = false;
      } else if (d.trial) {
        const trial = trials.find((id) => id === d.trial);
        if (trial) return this.train(trial);
      } else if (btn.id === "reset-training" && window.confirm(t("training.confirm"))) {
        c.resetTraining();
        note = t("training.resetDone");
      } else if (d.mode) c.select(d.mode as Difficulty, s.temple);
      else if (d.temple) c.select(s.mode, d.temple as Temple);
      else if (d.from) {
        if (!c.transfer(d.from as "pack" | "locker", Number(d.index))) note = h("blocked");
      } else if (d.recipe) {
        const recipe = this.recipes[Number(d.recipe)];
        if (c.craft(recipe))
          note = h("made", {
            item: itemName({ ...recipe, grade: (recipe.grade + 1) as ItemStack["grade"] }),
          });
      } else if (d.seed) {
        c.select("challenge", d.id as Temple);
        return depart(Number(d.seed));
      } else if (btn.id === "depart") return depart();
      else if (btn.id === "locale") return changeLanguage();
      this.show(note);
    };
    this.panel.ondragstart = (e) => {
      const source = (e.target as Element).closest<HTMLElement>("[data-from]");
      if (source)
        e.dataTransfer?.setData(
          "application/x-temple-stack",
          source.dataset.from + ":" + source.dataset.index,
        );
    };
    this.panel.ondragover = (e) => {
      if ((e.target as Element).closest("[data-to]")) e.preventDefault();
    };
    this.panel.ondrop = (e) => {
      e.preventDefault();
      const to = (e.target as Element).closest<HTMLElement>("[data-to]")?.dataset.to;
      const [from, index] = (e.dataTransfer?.getData("application/x-temple-stack") ?? "").split(":");
      if (to && (from === "locker" || from === "pack") && from !== to)
        this.show(c.transfer(from, Number(index)) ? "" : h("blocked"));
    };
  }

  hide() {
    this.panel.hidden = true;
    document.getElementById("temple")!.inert = false;
    this.page = "route";
    this.recommend = false;
  }

  showCourt(note = "") {
    this.page = "training";
    this.show(note);
  }

  show(note = "") {
    const { mode, temple, progress } = this.c.data;
    const cleared = temples.filter((id) => getLevelRecord(progress, "normal", id).bestStars).length;
    this.panel.hidden = false;
    document.getElementById("temple")!.inert = true;
    const warning = this.c.store.warning;
    const current = this.page;
    const accent =
      styles[current === "training" ? "training" : current === "codex" && this.guide ? this.guide : temple];
    this.panel.style.setProperty("--hue", accent.ink);
    this.panel.style.setProperty("--lit", accent.highlight);
    this.panel.scrollTop = 0;
    this.panel.innerHTML = `<div class="sanctum${this.recommend ? " first-run" : ""}">
      <div class="mast"><div>${icon("relic")}<h1>${t("scene.title")}</h1></div>
        <span>${h("levels", { n: cleared })}</span><button id="locale">${language()}</button></div>
      <div class="tabs">${pages.map((p) => `<button data-page="${p}" aria-pressed="${p === current}">${h(p)}</button>`).join("")}</div>
      ${warning ? `<p class="warning">${h(warning)}</p>` : ""}
      ${note ? `<p role="status">${note}</p>` : ""}
      ${
        current === "route" || current === "workshop"
          ? `<div class="head">
        <h2>${h("home")}</h2><div class="modes">${modes.map((m) => `<button data-mode="${m}" aria-pressed="${m === mode}" ${unlocked(progress, m, temple) ? "" : "disabled"}>${modeName(m)}</button>`).join("")}</div>
      </div>${
        current === "route"
          ? `${this.recommend ? this.departure() : ""}${this.route()}${this.recommend ? "" : this.departure()}`
          : `${this.workshop()}${this.departure()}`
      }`
          : current === "training"
            ? court(progress.trainingCompleted)
            : current === "history"
              ? this.history()
              : current === "codex"
                ? this.codex()
                : `<div class="sheet"><h2>${h("settings")}</h2><p>${t("debug.language")} · ${getLanguage() === "en" ? "English" : "简体中文"}</p>
      <p>${t("scene.controls")} ${h("drop")}</p><p>${h("local")}</p>
      <button id="hub-sound" aria-pressed="${this.audio.enabled}">${t(this.audio.enabled ? "scene.soundOn" : "scene.soundOff")}</button><p></p>
      ${this.preferences.markup()}
      <p><a href="${new URL("notices.txt", document.baseURI).href}" target="_blank" rel="noopener">${t("scene.notices")}</a></p>
      <button id="reset-training">${t("training.resetMarks")}</button><p></p><p>${h("practice")}</p></div>`
      }
      </div>`;
  }

  private route() {
    const { progress, mode, temple } = this.c.data;
    return `${this.recommend ? `<button class="recommend" data-page="training">${icon("relic")} ${t("training.recommend")} ›</button>` : ""}
      ${this.recommend ? "" : `<p>${h(unlocked(progress, "hard", "qin") ? "open" : "normalGate")}</p>`}
      <div class="route">${temples
        .map((id) => {
          const r = getLevelRecord(progress, mode, id);
          const lock = !unlocked(progress, mode, id);
          return `<button class="site ${id} ${r.border}" data-temple="${id}" style="--site:${styles[id].ink}" aria-pressed="${id === temple}" ${lock ? "disabled" : ""}>
          <small>${h("stage", { n: numberOf(id) })}</small>${monument(id)}<strong>${title(id)}</strong>
          <span>${lock ? h("nextGate") : starRow(r.bestStars)}</span>
          ${!lock && r.border !== "none" ? `<small>${t("border." + r.border)}</small>` : ""}
        </button>`;
        })
        .join("")}</div>`;
  }

  private departure() {
    const { mode, temple, progress, pack } = this.c.data;
    const r = getLevelRecord(progress, mode, temple);
    const size = mapSize(temple, mode);
    const brief = this.recommend
      ? `<p class="welcome-goal">${h("welcomeGoal")}</p><p class="welcome-controls">${h("welcomeControls")}</p>`
      : `<p class="temple-info">${t("templeInfo." + temple)}</p>
      <p>${h("items", { n: pack.length, max: this.c.slots })} · ${h("max", { grade: grade(this.c.cap) })} · ${t(r.relicObtained ? "debug.relicObtained" : r.keyStored ? "debug.keyHeld" : "debug.keyNone")}</p>
      <p>${mode === "challenge" ? h("challenge", { par: parameters(temple, mode).parTimeSeconds }) : h("best") + " · " + r.bestScore}</p>`;
    return `<div class="depart"><div><strong>${title(temple)} · ${size} × ${size}</strong>
      ${brief}
      </div><button id="depart">${h("go")} ›</button></div>${this.recommend ? "" : `<p>${h("rule")}</p>`}`;
  }

  private workshop() {
    if (!this.c.workshopOpen) return `<div class="sheet">${h("unlockBench")}</div>`;
    const { locker, pack } = this.c.data;
    const items = [...locker, ...pack];
    this.recipes = [...new Map(items.map((item) => [item.type + item.grade, item])).values()];
    const stacks = (from: "locker" | "pack") => {
      const list = this.c.data[from];
      return `<div class="sheet" data-to="${from}"><h3>${h(from)}</h3>${list
        .map(
          (s, i) => `<button
        data-from="${from}" data-index="${i}" draggable="true" ${s.grade > this.c.cap ? "disabled" : ""}>
        ${icon(s.type)} ${itemLabel(s)} ${from === "locker" ? "→" : "←"}</button>`,
        )
        .join("")}
        ${from === "pack" ? '<div class="vacant">+</div>'.repeat(this.c.slots - pack.length) : list.length ? "" : h("empty")}</div>`;
    };
    return `<p>${h("move")}</p><div class="work">${stacks("locker")}${stacks("pack")}
      <div class="sheet"><h3>${h("bench")}</h3><small>${h("max", { grade: grade(this.c.cap) })}</small><p>${h("craftHint")}</p>${this.recipes
        .map((s, i) => {
          const a = countItems(locker, s.type, s.grade),
            b = countItems(pack, s.type, s.grade);
          if (s.grade === 4) return "";
          return `<button data-recipe="${i}" ${a + b < 3 || s.grade >= this.c.cap ? "disabled" : ""}>
          ${icon(s.type)}<span>${itemName(s)} ×3 → ${grade(s.grade + 1)}<br>${h("materials", { a, b })}</span></button>`;
        })
        .join("")}</div></div>`;
  }

  private codex() {
    const s = this.c.data;
    const guide = this.guide ?? s.temple;
    const entry = (art: string, name: string, text: string) =>
      `<article class="sheet">${art}<h3>${name}</h3><p>${text}</p></article>`;
    return `<div class="codex">${temples
      .map((id) => {
        const found = modes.some((mode) => getLevelRecord(s.progress, mode, id).relicObtained);
        return entry(
          found ? relicArt(id) : icon("relic"),
          found ? t("relic." + id) : title(id),
          found ? t("relicInfo." + id) + " " + h("relicEffect") : h("relicHint"),
        );
      })
      .join("")}${entry(icon("hammer"), h("tool"), h("toolInfo"))}
    ${ITEM_TYPES.map((type) =>
      entry(
        icon(type),
        t(ITEM_NAME_KEYS[type]),
        s.discovered.includes(type) ? t(ITEM_DESC_KEYS[type]) : h("itemHint"),
      ),
    ).join("")}</div>
    <h2>${h("guardians")}</h2><p>${h("guardianHint")}</p>
    <div class="guide-tabs">${temples.map((id) => `<button data-guide="${id}" aria-pressed="${guide === id}">${title(id)}</button>`).join("")}</div>
    <div class="site-story">${monument(guide)}<p>${t("story." + guide)}</p></div>
    <div class="codex tactics">${GUARDIAN_IDS.map((id, index) => {
      const guard = GUARDIAN_CONFIG[id];
      return entry(
        `<img class="portrait" alt="" src="${this.portrait(guide, id)}" style="--role:${guard.color}"><span class="guard-mark" aria-hidden="true" style="color:${guard.color}"><span class="symbol">${guardSymbols[id]} </span>${t(guard.shortKey)}</span>`,
        t("skins." + uniforms[guide][index]) + " · " + t(guard.nameKey),
        t("guardian." + id + ".desc"),
      );
    }).join("")}</div>`;
  }

  private history() {
    const { progress, bestEquipment } = this.c.data;
    const rows = Object.entries(progress.challengeScores)
      .reverse()
      .map(([key, score]) => {
        const [version, id, num] = key.split(":");
        const temple = temples.find((t) => t === id);
        if (!temple || !/^[0-9.]+$/.test(version) || !/^\d+$/.test(num) || +num > 0xffffffff) return "";
        const gear = bestEquipment[key];
        const info = gear
          ? [
              gear.items.map(itemLabel).join(", ") || h("empty"),
              t(
                gear.relicAlreadyObtained
                  ? "debug.relicObtained"
                  : gear.carriedKey
                    ? "debug.keyHeld"
                    : "debug.keyNone",
              ),
            ].join(" · ")
          : "";
        return `<div class="record sheet"><div><strong>${title(temple)} · ${t("debug.seedValue", { seed: num })}</strong>
        <p>${h("version", { version })} · ${info}</p></div><b>${Math.round(score)}</b>
        ${
          version === CHALLENGE_RULES_VERSION && unlocked(progress, "challenge", temple)
            ? `<button data-id="${id}" data-seed="${num}">${t("debug.retrySameSeed")}</button>`
            : ""
        }</div>`;
      })
      .join("");
    return `<p>${h("historyHint")}</p>${rows || `<div class="sheet">${h("noBest")}</div>`}`;
  }
}

export function breakdown(r: RunResult, c: Campaign) {
  const won = r.status === "cleared";
  const best =
    r.difficulty === "challenge"
      ? getChallengeBestScore(c.data.progress, r.levelId, r.seed)
      : getLevelRecord(c.data.progress, r.difficulty, r.levelId).bestScore;
  const lines = [
    [t("debug.coins"), r.coinScore],
    [t("debug.gems"), r.gemScore],
    [h("shatter"), r.shatterScore],
    [t("debug.relic"), r.relicScore],
  ];
  if (r.difficulty === "challenge") lines.push([h("time"), r.timeBonus], [h("safe"), r.noDamageBonus]);
  return `<p>${t("debug.seedValue", { seed: r.seed })} · ${r.elapsedSeconds.toFixed(2)}s</p>
    ${best ? `<p>${h("best")} · ${Math.round(best)}</p>` : ""}
    <div class="tally">${lines.map(([key, n]) => `<span>${key} <b>${Math.round(+n)}</b></span>`).join("")}</div>
    <p>${[
      ["clear", won],
      ["noDoll", !r.usedDoll],
      ["kill", r.killBeforeFrenzy],
    ]
      .map(([key, on]) => (won && on ? "★ " : "☆ ") + h(String(key)))
      .join(" · ")}</p>
    <p>${won ? h("returned", { n: totalItemCount(r.remainingItems) }) : h("lost") + (r.keyConsumed ? " " + h("keyLost") : "")}</p>`;
}
