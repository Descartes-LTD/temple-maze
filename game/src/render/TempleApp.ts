/**
 * Browser shell for 3D play.
 *
 * TempleApp is deliberately the only layer that touches the DOM, input
 * devices, rAF clock, sound and SaveStore. It turns user gestures into commands
 * for the campaign/training session, advances the fixed-step engine, and asks
 * TempleScene/Overlay to paint the current state. Gameplay rules and
 * persistence invariants live in `src/core`.
 */
import { Preferences } from "./preferences";
import { relicArt } from "./procedural/relics";
import { worldFor, styles } from "./procedural/themes";
import { Soundscape } from "./procedural/audio";
import { Signals, type Signal } from "./procedural/signals";
import { TrainingSession } from "../core/training";
import { trials, type Trial } from "../data/levels/training";
import { lessonHud, lessonMenu, practiceBench, trainingMarkup } from "./training";
import { Campaign, execute } from "../core/campaign";
import { SaveStore, type Command } from "../core/save";
import { Sanctuary, breakdown } from "./sanctuary";
import type { PixiSanctuary } from "./pixi/PixiSanctuary";
import type { PixiGameUI } from "./pixi/PixiGameUI";
import "./pixi-hud.css";
import { GameEngine, type GuardianRuntime } from "../core/engine";
import { GRADE_KEYS, ITEM_DESC_KEYS, ITEM_NAME_KEYS, LOGIC_HZ, pickRunSeed } from "../core/config";
import { createReplay, REPLAY_SEED, type ReplayEnding } from "../debug2d/replay";
import type { Direction, Difficulty, GuardianId, Point } from "../core/types";
import type { Temple } from "../data/levels/campaign";
import { debugArena, createChallengeLevel } from "../data/levels/debugArena";
import { getLanguage, setLanguage, t } from "../i18n";
import { loadAssets } from "./assets";
import { TempleScene } from "./scene";
import { Overlay } from "./overlay";
import { VIEW, position } from "./view";
import { markup, icon } from "./ui";
import { platform } from "../platform";
import type { PlatformHost, RunEndReason } from "../platform/types";

const READY_MS = 3000;
const keys: Record<string, Direction> = {
  w: "up",
  a: "left",
  s: "down",
  d: "right",
  arrowup: "up",
  arrowleft: "left",
  arrowright: "right",
  arrowdown: "down",
};
const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const put = (id: string, text: string) => {
  const node = el(id);
  if (node.textContent !== text) node.textContent = text;
};

/**
 * Owns the page lifecycle for one run at a time: hub ↔ expedition ↔ pause,
 * plus the independent Trial Court flow. Input timestamps and frame time both
 * enter the simulation through `advance()` so held keys and replays share one
 * clock. It never mutates engine state directly except through commands.
 */
export class TempleApp {
  private preferences = new Preferences();
  private audio = new Soundscape(this.preferences);
  private lost = false;
  private signals = new Signals();
  private scene!: TempleScene;
  private overlay!: Overlay;
  private game!: GameEngine;
  private campaign?: Campaign;
  private training?: TrainingSession;
  private intro = false;
  private lessonSignature = "";
  private hub?: Sanctuary | PixiSanctuary;
  private hud?: PixiGameUI;
  private readonly usePixi = new URLSearchParams(location.search).get("ui") !== "dom";
  private readyMs = 0;
  private last = 0;
  private paused = false;
  private replay?: (step: number) => void;
  private slotSignature = "";
  private toastEnd = 0;
  private sampleStart = 0;
  private frames = 0;
  private fps = 0;
  private inputs = new Map<string, Direction>();
  private visible = (_: Point, g: GuardianRuntime) => this.scene.view.visible(this.game, g);
  /** A portal advertisement currently occupies the screen (audio muted, no ticks/input). */
  private adPaused = false;
  /** A campaign run (original or restored) is active and still owes one `runEnd`. */
  private runActive = false;
  private currentRunFirst = false;
  private startedRun = false;
  /** A departure is waiting for the platform's start-ad gate; UI actions are blocked. */
  private departing = false;
  readonly platformHost: PlatformHost = {
    setAdPaused: (paused: boolean) => this.setAdPaused(paused),
  };

  async start(root: HTMLElement) {
    if (this.usePixi) {
      await import("./pixi-base.css");
    } else {
      await Promise.all([
        import("./temple.css"),
        import("./qin.css"),
        import("./mobile.css"),
        import("./sanctuary.css"),
        import("./training.css"),
      ]);
    }
    let warning = "";
    this.game = new GameEngine(debugArena, { difficulty: "normal", seed: pickRunSeed() });
    // `?mode=lab` is a developer route; portal builds always boot the campaign.
    if (__PORTAL__.platform !== "none" || new URLSearchParams(location.search).get("mode") !== "lab") {
      const c = (this.campaign = new Campaign(new SaveStore()));
      await setLanguage(c.data.language);
      if (c.data.active) {
        try {
          this.game = c.restore();
          if (!c.data.active.step && !c.data.active.commands.length) this.readyMs = READY_MS;
        } catch {
          c.cancelInvalidCheckpoint();
          warning = t("hub.invalid");
        }
      }
      const hubArgs = [
        c,
        (seed?: number) => this.depart(seed),
        () => this.changeLanguage(root),
        (id: Trial) => this.beginTrial(id),
        this.audio,
        this.preferences,
        (temple: Temple, role: GuardianId) => this.scene.guardianPortrait(temple, role),
      ] as const;
      if (this.usePixi) {
        const { PixiSanctuary } = await import("./pixi/PixiSanctuary");
        this.hub = new PixiSanctuary(...hubArgs);
      } else {
        this.hub = new Sanctuary(...hubArgs);
      }
      this.paused = true;
    }
    // A restored active expedition has already begun; it still owes one runEnd.
    this.runActive = !!this.campaign?.data.active;
    this.layout(root);
    const canvas = el<HTMLCanvasElement>("world");
    this.scene = new TempleScene(canvas, await loadAssets(undefined, true));
    canvas.addEventListener("webglcontextlost", (e) => {
      e.preventDefault();
      this.lost = true;
      this.audio.stop();
      this.pause(true);
      el("graphics-lost").hidden = false;
      el<HTMLButtonElement>("reload").focus();
    });
    // Three restores its renderer first. Rebuild transient framebuffers and
    // redraw the paused game, leaving the player's next move to them.
    canvas.addEventListener("webglcontextrestored", () => {
      this.scene.restoreGraphics();
      this.lost = false;
      this.resize();
      el("graphics-lost").hidden = true;
    });
    this.resize();
    window.addEventListener("resize", this.resize);
    window.addEventListener("blur", () => this.pause(true));
    window.addEventListener("pagehide", () => this.pause(true));
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) {
        this.audio.stop();
        this.pause(true);
      }
    });
    window.addEventListener("keydown", this.key);
    window.addEventListener("keyup", (e) => this.release(e.code, e.timeStamp));
    this.last = this.sampleStart = performance.now();
    if (this.usePixi) {
      const { PixiGameUI } = await import("./pixi/PixiGameUI");
      this.hud = new PixiGameUI({
        hold: (id, dir) => this.press(id, dir, performance.now()),
        release: (id) => this.release(id, performance.now()),
        cast: (slot) => this.cast(slot),
        drop: (slot) => this.drop(slot),
      });
      await this.hud.init();
      el("temple").classList.add("pixi-ui");
      if (this.campaign) el("temple").classList.add("pixi-campaign");
      this.hud.bindDom();
    }
    this.paint(0);
    if (this.campaign?.data.active) this.pause(true);
    else if (this.hub) this.hub.show(warning);
    else {
      this.readyMs = READY_MS;
      this.pause(false);
    }
    // Only the real campaign shell talks to portal SDKs; `?mode=lab` is internal.
    if (this.hub) platform.ready();
    requestAnimationFrame(this.frame);
  }

  private async changeLanguage(root: HTMLElement) {
    const selected = el<HTMLSelectElement>("level")?.value;
    const inHub = this.hub?.open;
    await setLanguage(getLanguage() === "en" ? "zh-CN" : "en");
    if (this.campaign) {
      this.campaign.data.language = getLanguage();
      this.campaign.store.write();
    }
    this.layout(root);
    if (selected) el<HTMLSelectElement>("level").value = selected;
    this.resize();
    if (inHub) this.hub!.show();
    else this.pause(true);
  }

  private beginTrial(id: Trial) {
    if (this.campaign!.data.active) return;
    this.hub!.hide();
    this.training = new TrainingSession(id);
    this.intro = true;
    this.loadLesson();
  }

  private loadLesson() {
    const s = this.training!;
    this.game = s.game;
    this.readyMs = this.intro && s.trial !== "craft" ? READY_MS : 0;
    this.inputs.clear();
    el("temple").className = "normal training " + s.trial + this.pixiClasses();
    this.slotSignature = "";
    this.toastEnd = 0;
    this.setMap(false);
    this.resize();
    this.pause(this.intro);
  }

  private lessonAction(action: string, root: HTMLElement) {
    const s = this.training;
    if (!s) return;
    switch (action) {
      case "start":
        this.intro = false;
        this.pause(false);
        break;
      case "sound":
        this.audio.toggle();
        this.pause(true);
        break;
      case "language":
        void this.changeLanguage(root);
        break;
      case "next":
        s.next();
        this.loadLesson();
        break;
      case "replay":
        this.beginTrial(s.trial);
        break;
      case "reset":
        s.reset();
        this.intro = false;
        this.loadLesson();
        break;
      case "practice":
        s.practice();
        this.updateLesson();
        break;
      case "home":
      case "court":
        this.audio.stop();
        this.paused = true;
        this.inputs.clear();
        this.training = undefined;
        this.readyMs = 0;
        this.showCountdown();
        for (const node of document.querySelectorAll<HTMLElement>("#atlas, #pad, #pause, .gear")) {
          node.inert = false;
        }
        for (const id of ["lesson", "lesson-menu", "bench"]) el(id).hidden = true;
        if (action === "home") this.hub!.show();
        else this.hub!.showCourt(s.trial === "escape" && s.state === "complete" ? t("training.ready") : "");
    }
  }

  private updateLesson() {
    const s = this.training!;
    if (s.state === "complete") this.campaign!.recordTraining(trials.indexOf(s.trial));
    if (s.state !== "playing") this.pause(true);
    else if (s.trial === "craft") el("bench").innerHTML = practiceBench(s);
  }

  /** Abandon an active run for the given reason and notify the platform once. */
  private endRun(reason: RunEndReason) {
    this.campaign!.abandon(this.game);
    this.notifyRunEnd(reason);
  }

  private notifyRunEnd(reason: RunEndReason) {
    if (!this.runActive) return;
    this.runActive = false;
    platform.runEnd({ firstRunInSession: this.currentRunFirst, reason });
  }

  /** Leave the current run to return to the hub. Blocked while a departure awaits an ad. */
  private leave() {
    if (this.departing) return false;
    if (!this.campaign?.data.active) return true;
    if (!window.confirm(t("hub.confirm"))) return false;
    this.endRun("abandon");
    return true;
  }

  /** Like `leave`, but an active run abandoned only to restart reports "restart". */
  private leaveForRestart() {
    if (!this.campaign?.data.active) return true;
    if (!window.confirm(t("hub.confirm"))) return false;
    this.endRun("restart");
    return true;
  }

  private async depart(seed?: number) {
    if (this.departing) return;
    this.departing = true;
    try {
      if (!this.leaveForRestart()) return;
      try {
        this.game = this.campaign!.start(seed);
      } catch {
        this.hub!.show(t("hub.failedMap"));
        return;
      }
      this.runActive = true;
      this.currentRunFirst = !this.startedRun;
      this.startedRun = true;
      this.hub!.hide();
      // Gameplay stays paused (hub-hidden pause state) until the ad gate resolves.
      await platform.runStart({ firstRunInSession: this.currentRunFirst });
    } finally {
      this.departing = false;
    }
    this.resetScene();
  }

  private layout(root: HTMLElement) {
    const canvas = root.querySelector("#world");
    root.innerHTML = markup(this.game.difficulty, !!this.campaign);
    el("temple").insertAdjacentHTML("beforeend", trainingMarkup);
    this.lessonSignature = "";
    if (this.training) el("temple").className = "normal training " + this.training.trial + this.pixiClasses();
    for (const id of ["lesson", "lesson-menu", "bench"]) {
      el(id).onclick = (event) => {
        const action = (event.target as Element).closest<HTMLElement>("[data-action]")?.dataset.action;
        if (action) this.lessonAction(action, root);
      };
    }
    if (canvas) el("world").replaceWith(canvas);
    document.title = t("scene.title");
    this.overlay = new Overlay(el("map"), el("markers"));
    this.slotSignature = "";
    this.toastEnd = 0;
    el("reload").onclick = () => location.reload();
    el("sound").onclick = () => {
      this.audio.toggle();
      this.soundLabel();
    };
    el("pause").onclick = () => this.pause(true);
    el("resume").onclick = () => this.pause(false);
    el("atlas").onclick = () => this.setMap(!this.mapExpanded);
    if (this.campaign) {
      el("retry").onclick = () => this.depart(this.game.seed);
      el("fresh").onclick = () => this.depart();
      el("return").onclick = () => {
        if (!this.leave()) return;
        this.audio.stop();
        el("menu").hidden = true;
        this.hub!.show();
      };
    } else {
      el("retry").onclick = () => this.newGame(this.game.difficulty, this.game.seed);
      el("watch-clear").onclick = () => this.newGame("normal", REPLAY_SEED, "cleared");
      el("watch-fail").onclick = () => this.newGame("normal", REPLAY_SEED, "failed");
      el("new").onclick = () => this.newGame(el<HTMLSelectElement>("level").value as Difficulty);
    }
    el("language").onclick = () => this.changeLanguage(root);
    el("mallet").onclick = () => this.hammer();
    const slots = el("slots");
    let timer = 0,
      dropped = false;
    const slot = (e: Event) => (e.target as Element).closest<HTMLButtonElement>("[data-slot]");
    slots.onpointerdown = (e) => {
      const btn = slot(e);
      clearTimeout(timer);
      dropped = false;
      if (this.readyMs || !btn || btn.disabled) return;
      timer = window.setTimeout(() => {
        if (btn.isConnected) {
          dropped = true;
          this.drop(Number(btn.dataset.slot));
        }
      }, 600);
    };
    slots.onpointerup = slots.onpointercancel = slots.onpointerleave = () => clearTimeout(timer);
    slots.oncontextmenu = (e) => e.preventDefault();
    slots.onclick = (e) => {
      const btn = slot(e);
      if (btn && !dropped) this.cast(Number(btn.dataset.slot));
      dropped = false;
    };
    const pad = el("pad");
    const pointInput = (e: PointerEvent) => {
      const btn = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>("[data-dir]");
      const id = "touch" + e.pointerId;
      if (btn) this.press(id, btn.dataset.dir as Direction, e.timeStamp);
      else this.release(id, e.timeStamp);
    };
    pad.onpointerdown = (e) => {
      e.preventDefault();
      pad.setPointerCapture(e.pointerId);
      pointInput(e);
    };
    pad.onpointermove = (e) => {
      if (pad.hasPointerCapture(e.pointerId)) pointInput(e);
    };
    pad.onpointerup =
      pad.onpointercancel =
      pad.onlostpointercapture =
        (e) => this.release("touch" + e.pointerId, e.timeStamp);
    if (this.hud) {
      el("temple").classList.add("pixi-ui");
      if (this.campaign) el("temple").classList.add("pixi-campaign");
      this.hud.bindDom();
    }
  }

  private pixiClasses() {
    return this.hud ? " pixi-ui" + (this.campaign ? " pixi-campaign" : "") : "";
  }

  private newGame(difficulty: Difficulty, seed = pickRunSeed(), ending?: ReplayEnding) {
    this.game = new GameEngine(difficulty === "challenge" ? createChallengeLevel(seed) : debugArena, {
      difficulty,
      seed,
    });
    this.replay = undefined;
    if (ending) {
      const apply = createReplay(this.game, ending, this.visible);
      this.replay = (step) => {
        this.scene.view.follow(position(this.game.player), 1 / LOGIC_HZ);
        apply(step);
      };
    }
    el<HTMLSelectElement>("level").value = difficulty;
    this.resetScene();
  }

  private resetScene() {
    this.readyMs = this.replay ? 0 : READY_MS;
    el("temple").className = this.game.difficulty + this.pixiClasses();
    this.setMap(false);
    this.toastEnd = 0;
    this.slotSignature = "";
    this.resize();
    this.pause(false);
  }

  private resize = () => {
    const stage = el("temple");
    const w = stage.clientWidth,
      h = stage.clientHeight;
    if (!w || !h) return;
    if (this.lost) return;
    this.scene.still = this.preferences.motion;
    const markers = el<HTMLCanvasElement>("markers");
    markers.width = w;
    markers.height = h;
    this.scene.resize(
      w,
      h,
      this.game.difficulty === "challenge" ? VIEW.challengeAspect : w / h,
      this.game.training,
    );
    this.paint(0);
  };

  private get mapExpanded() {
    return el("atlas").ariaExpanded === "true";
  }

  private setMap(expanded: boolean) {
    el("atlas").ariaExpanded = String(expanded);
  }

  private soundLabel() {
    const enabled = this.audio.enabled;
    put("sound", t(enabled ? "scene.soundOn" : "scene.soundOff"));
    el("sound").ariaPressed = String(enabled);
    el("sound").hidden = !worldFor(this.game.level.theme);
  }

  private showCountdown() {
    const hidden = this.paused || !this.readyMs;
    el("countdown").hidden = hidden;
    if (!hidden) {
      put("ready-digit", String(Math.ceil(this.readyMs / 1000)));
      el("ready-arc").style.strokeDashoffset = String(1 - this.readyMs / READY_MS);
    }
  }

  /**
   * Portal ad pause: only freezes the shell (no ticks, no input, no audio).
   * It never changes `paused`, so releasing it cannot resume a pause owned by
   * the player, a result screen or the hub.
   */
  private setAdPaused(paused: boolean) {
    if (this.adPaused === paused) return;
    this.adPaused = paused;
    const g = this.game as GameEngine | undefined;
    if (paused) {
      this.audio.stop();
      this.inputs.clear();
      if (g && !this.replay && g.player.heldDirection) this.command(["release", g.player.heldDirection]);
      this.showCountdown();
    } else {
      this.last = performance.now();
      if (g && !this.paused) this.audio.start(g);
    }
  }

  private pause(value: boolean) {
    if (this.hub?.open || (this.lost && !value)) return;
    // External resume is blocked while an ad occupies the screen or a departure
    // waits for the platform's start-ad gate.
    if (!value && (this.departing || this.adPaused)) return;
    const g = this.game;
    const s = this.training;
    this.paused = value || !!g.result || (!!s && s.state !== "playing");
    this.inputs.clear();
    if (!this.replay && g.player.heldDirection) this.command(["release", g.player.heldDirection]);
    if (!this.paused && !this.adPaused) this.audio.start(g);
    else if (s || !g.result || document.hidden || this.adPaused) this.audio.stop();
    this.soundLabel();
    if (this.paused && !s) this.campaign?.checkpoint(g, true);
    this.showCountdown();
    this.last = performance.now();
    this.frames = 0;
    this.sampleStart = this.last;
    if (s) {
      const bench = s.trial === "craft";
      el("lesson").hidden = bench || this.paused;
      el("bench").hidden = !bench || this.paused;
      el("lesson-menu").hidden = !this.paused;
      el("lesson-menu").classList.toggle("resolved", s.state !== "playing");
      for (const node of document.querySelectorAll<HTMLElement>("#atlas, #pad, #pause, .gear")) {
        node.inert = this.paused;
      }
      if (this.paused) {
        this.setMap(false);
        el("lesson-menu").innerHTML = lessonMenu(s, this.intro, this.audio.enabled);
      } else {
        this.intro = false;
        if (bench) el("bench").innerHTML = practiceBench(s);
      }
      return;
    }
    el("menu").hidden = !this.paused;
    if (!this.paused) return;
    this.setMap(false);
    el("resume").hidden = !!g.result;
    put("heading", g.result ? t("runStatus." + g.status) : t("debug.paused"));
    put(
      "summary",
      g.result
        ? t("debug.resultSummary", {
            status: t("difficulty." + g.difficulty),
            stars: g.result.stars,
            score: Math.round(g.result.score),
            border: t("border." + g.result.border),
          })
        : t("debug.seedValue", { seed: g.seed }),
    );
    if (this.campaign) {
      el("return").textContent = t(g.result ? "hub.back" : "hub.abandon");
      el("breakdown").innerHTML = g.result ? breakdown(g.result, this.campaign) : "";
      el("fresh").hidden = g.difficulty !== "challenge";
      put("warning", this.campaign.store.warning ? t("hub." + this.campaign.store.warning) : "");
    }
    const { calls, triangles } = this.scene.renderer.info.render;
    put("metrics", t("scene.metrics", { fps: this.fps, calls, triangles }));
  }

  private press(id: string, dir: Direction, time: number) {
    if (this.replay || this.paused || this.adPaused || this.departing || this.inputs.get(id) === dir)
      return;
    this.advance(time);
    if (this.paused || this.adPaused) return;
    this.inputs.delete(id);
    this.inputs.set(id, dir);
    // Only a direction still held at zero should move the player.
    if (!this.readyMs) this.command(["press", dir]);
  }
  private release(id: string, time: number) {
    if (this.adPaused || this.departing) return;
    const direction = this.inputs.get(id);
    if (!direction) return;
    this.advance(time);
    this.inputs.delete(id);
    if (this.readyMs) return;
    const held = [...this.inputs.values()].at(-1);
    if (!held) this.command(["release", direction]);
    else if (held !== this.game.player.heldDirection) this.command(["press", held]);
  }

  private key = (e: KeyboardEvent) => {
    if (this.hub?.open || this.lost || this.adPaused || this.departing) return;
    const k = e.key.toLowerCase();
    if (this.training && k === "r" && !e.repeat) {
      if (this.training.state === "playing") {
        this.training.reset();
        this.intro = false;
        this.loadLesson();
      } else this.beginTrial(this.training.trial);
      return;
    }
    if (this.training?.trial === "craft" && k !== "escape") return;
    const mapKey = k === "m" || (k === "tab" && !e.shiftKey);
    if (mapKey && !this.paused && !e.altKey && !e.ctrlKey && !e.metaKey) {
      // Consume repeated Tab events too, so holding the key cannot move focus.
      e.preventDefault();
      if (!e.repeat) this.setMap(!this.mapExpanded);
      return;
    }
    if (e.repeat) return;
    if (k === "escape") {
      if (this.mapExpanded) this.setMap(false);
      else this.pause(!this.paused);
      return;
    }
    if (e.target instanceof HTMLSelectElement) return;
    if (k === "r") {
      if (this.campaign) {
        this.pause(true);
        this.depart();
      } else this.newGame(this.game.difficulty);
      return;
    }
    if (this.paused) return;
    if (keys[k]) {
      e.preventDefault();
      this.press(e.code, keys[k], e.timeStamp);
    } else if (k === "e") this.hammer();
    else if (/^Digit[1-5]$/.test(e.code) && e.shiftKey) this.drop(Number(e.code.at(-1)) - 1);
    else if (/^[1-5]$/.test(k)) this.cast(Number(k) - 1);
  };

  private toast(message: string) {
    put("toast", message);
    this.toastEnd = performance.now() + 1300;
  }
  private feedback(event: Signal) {
    this.scene.signal(event);
    this.audio.cue(event, this.game);
    if (!this.preferences.motion && (event.cue === "alert" || event.cue === "doll")) {
      el("temple")
        .querySelector(".vignette")
        ?.animate([{ boxShadow: "inset 0 0 84px #d53119" }, { boxShadow: "inset 0 0 0 transparent" }], {
          duration: 580,
        });
    }
  }

  private command(input: Command) {
    const ok =
      !this.training && this.campaign ? this.campaign.input(this.game, input) : execute(this.game, input);
    if (ok && (input[0] === "cast" || input[0] === "hammer"))
      this.feedback({ cue: input[0], at: position(this.game.player), time: this.game.elapsedSeconds });
    return ok;
  }

  private drop(i: number) {
    if (this.paused || this.adPaused || this.departing || this.replay || this.readyMs) return;
    this.advance(performance.now());
    if (this.paused || this.adPaused) return;
    const item = this.game.inventory[i];
    if (item && this.command(["drop", i]))
      this.toast(t("hub.dropped", { item: t(ITEM_NAME_KEYS[item.type]) }));
  }

  private cast(i: number) {
    if (this.paused || this.adPaused || this.departing || this.replay || this.readyMs) return;
    this.advance(performance.now());
    if (this.paused || this.adPaused) return;
    const item = this.game.inventory[i];
    if (!item) return;
    this.toast(
      this.command(["cast", i, this.game.lockTarget(this.visible)?.id ?? null])
        ? t("debug.itemUsed", { item: t(ITEM_NAME_KEYS[item.type]) })
        : t("debug.noTarget"),
    );
  }
  private hammer() {
    if (this.paused || this.adPaused || this.departing || this.replay || this.readyMs) return;
    this.advance(performance.now());
    if (this.paused || this.adPaused) return;
    if (!this.command(["hammer"]))
      this.toast(t(this.game.hammerCooldownRemaining ? "debug.hammerCooldown" : "scene.noHammer"));
  }

  private advance(now: number) {
    if (this.paused || this.adPaused || this.departing || now <= this.last) return;
    // Spend time on preparation before giving any remainder to the simulation.
    // Both frame and input timestamps go through this path.
    if (this.readyMs) {
      const elapsed = Math.min(now - this.last, this.readyMs);
      this.last += elapsed;
      this.readyMs -= elapsed;
      this.showCountdown();
      if (this.readyMs) return;
      const held = [...this.inputs.values()].at(-1);
      if (held) this.command(["press", held]);
    }
    const g = this.game,
      dolls = g.player.dolls;
    const stands = g.itemStands.size,
      blocked = g.blockedPickups,
      spent = g.keyConsumed;
    if (this.training) {
      const s = this.training;
      const reason = s.advance((now - this.last) / 1000);
      this.last = now;
      if (reason) {
        this.loadLesson();
        this.toast(t("training." + reason));
      } else if (s.state !== "playing") this.updateLesson();
      else if (g.player.dolls < dolls) this.toast(t("training.saved"));
      return;
    }
    g.tick(((now - this.last) / 1000) * (this.replay ? 8 : 1), this.replay);
    this.last = now;
    this.campaign?.checkpoint(g, spent !== g.keyConsumed);
    if (g.player.dolls < dolls) this.toast(t("scene.saved"));
    else if (g.blockedPickups !== blocked) {
      this.toast(t("debug.inventoryFull"));
      if (!this.preferences.motion)
        el("slots").animate([{ transform: "translateX(-4px)" }, { transform: "translateX(4px)" }], {
          duration: 75,
          iterations: 4,
        });
    } else if (stands > g.itemStands.size) {
      const held = g.lastPickup;
      if (held) this.toast(t(GRADE_KEYS[held.grade]) + " · " + t(ITEM_NAME_KEYS[held.type]));
    }
  }
  private previous = 0;
  private frame = (now: number) => {
    if (!this.paused && !this.adPaused) {
      this.advance(now);
      this.paint(Math.min(0.1, (now - this.previous) / 1000));
      if (this.game.result && !this.training) {
        this.pause(true);
        this.notifyRunEnd("result");
      }
      this.frames++;
      if (now - this.sampleStart >= 1000) {
        this.fps = Math.round((1000 * this.frames) / (now - this.sampleStart));
        this.scene.samplePerformance(this.fps);
        this.frames = 0;
        this.sampleStart = now;
      }
    }
    this.previous = now;
    requestAnimationFrame(this.frame);
  };

  private paint(dt: number) {
    const g = this.game;
    const world = worldFor(g.level.theme);
    const stage = el("temple");
    const expedition = !!world && world !== "training";
    stage.classList.toggle("qin", world === "qin");
    stage.classList.toggle("expedition", expedition);
    if (stage.dataset.theme !== g.level.theme) {
      stage.dataset.theme = g.level.theme;
      stage.style.setProperty("--banner", world ? styles[world].ink : null);
      stage.style.setProperty("--accent", world ? styles[world].highlight : null);
    }
    stage.classList.toggle(
      "pursuit",
      expedition && g.guardians.some((h) => h.behavior === "hunt" && h.condition === "normal"),
    );
    if (world) {
      for (const event of this.signals.poll(g)) this.feedback(event);
      this.audio.update(g);
    }
    put("place", t(expedition ? "temple." + world : "scene.title"));
    this.scene.draw(g, this.replay ? 0 : dt);
    const canLock = g.inventory.some((s) => s.type === "phase" || s.type === "petrify");
    const target = canLock ? g.lockTarget(this.visible) : null;
    this.overlay.draw(g, this.scene.view, target, this.mapExpanded, this.preferences);
    el("temple").classList.toggle("frenzy", g.finalFrenzy);
    el("temple").dataset.tile = g.player.tile.x + "," + g.player.tile.y;
    put("score", String(Math.round(g.currentScore)).padStart(5, "0"));
    put("coins", g.totalCoins - g.coins.size + "/" + g.totalCoins);
    put("gems", g.level.gemSpawns.length - g.remainingGems + "/" + g.level.gemSpawns.length);
    if (this.training) {
      const html = lessonHud(this.training);
      if (this.lessonSignature !== html) {
        this.lessonSignature = html;
        el("lesson").innerHTML = html;
      }
    }
    put("coins-left", String(g.coins.size));
    put("gems-left", String(g.remainingGems));
    put("seed", t("debug.seedValue", { seed: g.seed }));
    put("mode", this.replay ? t("debug.replaying") : t("difficulty." + g.difficulty));
    const seconds = Math.floor(g.elapsedSeconds);
    put(
      "clock",
      String(Math.floor(seconds / 60)).padStart(2, "0") + ":" + String(seconds % 60).padStart(2, "0"),
    );
    put("objective", t(g.finalFrenzy ? "debug.frenzyActive" : g.keyHeld ? "scene.wall" : "scene.collect"));
    document
      .querySelectorAll(".life svg")
      .forEach((s, i) => s.classList.toggle("spent", g.finalFrenzy || i >= g.player.dolls));
    document
      .querySelectorAll<HTMLElement>("[data-dir]")
      .forEach((b) => b.classList.toggle("pressed", g.player.heldDirection === b.dataset.dir));
    const slot = el("relic-slot");
    const owned = g.relicAcquiredThisRun || g.relicAlreadyObtained;
    const relic = owned ? (world ?? "training") : "";
    if (slot.dataset.item !== relic) {
      slot.dataset.item = relic;
      slot.innerHTML = relic ? relicArt(relic) : "";
      const label = !relic
        ? t("debug.relicNotObtained")
        : expedition
          ? t("relic." + world)
          : t("debug.relicObtained");
      slot.title = label;
      slot.setAttribute("aria-label", label);
    }
    const buffs = [g.keyHeld ? t("debug.keyHeld") : ""];
    for (const [key, end] of [
      ["speed", g.player.speedBuffUntil],
      ["lightFoot", g.player.lightFootUntil],
    ] as const) {
      if (end <= g.elapsedSeconds) continue;
      const bonus = key === "speed" ? g.player.speedBuffBonus : -g.player.lightFootReduction;
      const percent = (bonus > 0 ? "+" : "") + Math.round(bonus * 100) + "%";
      buffs.push(`${t("item." + key + ".short")} ${percent} · ${Math.ceil(end - g.elapsedSeconds)}s`);
    }
    put("effects", buffs.filter(Boolean).join("  ·  "));
    el("toast").hidden = performance.now() > this.toastEnd;
    const signature = JSON.stringify(g.inventory);
    if (this.slotSignature !== signature) {
      this.slotSignature = signature;
      el("slots").innerHTML = Array.from({ length: g.itemSlotsLimit }, (_, i) => {
        const s = g.inventory[i];
        const name = s ? t(GRADE_KEYS[s.grade]) + " · " + t(ITEM_NAME_KEYS[s.type]) : "";
        const description = s ? name + " · " + t(ITEM_DESC_KEYS[s.type]) : "";
        const label = s ? t("item." + s.type + ".short") : "";
        return `<button data-slot="${i}" ${s ? "" : "disabled"} title="${description}" aria-label="${s ? description + " ×" + s.count : i + 1}" class="grade${s?.grade ?? 0}">
          ${s ? icon(s.type) : ""}<kbd>${i + 1}</kbd>${s ? `<small>${label}</small><b>${s.count}</b><em>${"ⅠⅡⅢⅣⅤ"[s.grade]}</em>` : ""}</button>`;
      }).join("");
    }
    const hammer = el<HTMLButtonElement>("mallet");
    hammer.disabled = g.hammerCooldownRemaining > 0;
    hammer.querySelector("span")!.textContent = hammer.disabled ? g.hammerCooldownRemaining.toFixed(1) : "";
    hammer.classList.toggle(
      "ready",
      g.guardians.some(
        (h) =>
          (h.condition === "chaos" || h.condition === "petrify") &&
          Math.abs(g.player.tile.x - h.tile.x) + Math.abs(g.player.tile.y - h.tile.y) <= 1,
      ),
    );
  }
}
