/**
 * Browser shell for 3D play.
 *
 * TempleApp owns the page lifecycle, input devices, rAF clock, sound,
 * SaveStore and the campaign/training sessions. It advances the fixed-step
 * engine, asks TempleScene/Overlay to paint the world, and publishes a plain
 * state snapshot to the Pixi renderers. Gameplay rules and persistence
 * invariants live in `src/core`; no player-interface DOM/CSS exists here.
 */
import { Preferences } from "./preferences";
import { worldFor } from "./procedural/themes";
import { Soundscape } from "./procedural/audio";
import { Signals, type Signal } from "./procedural/signals";
import { TrainingSession } from "../core/training";
import { trials, type Trial } from "../data/levels/training";
import { Campaign, execute } from "../core/campaign";
import { SaveStore, type Command } from "../core/save";
import type { PixiSanctuary } from "./pixi/PixiSanctuary";
import type { PixiGameUI } from "./pixi/PixiGameUI";
import type { HudMenuItem, HudMenuState, HudState } from "./pixi/hudTypes";
import { lessonHudState, lessonMenuState, practiceBenchState } from "./trainingView";
import { GameEngine, type GuardianRuntime } from "../core/engine";
import { GRADE_KEYS, ITEM_NAME_KEYS, LOGIC_HZ, pickRunSeed } from "../core/config";
import { createReplay, REPLAY_SEED, type ReplayEnding } from "../debug2d/replay";
import type { Difficulty, Direction, GuardianId, Point, RunResult } from "../core/types";
import type { Temple } from "../data/levels/campaign";
import { debugArena, createChallengeLevel } from "../data/levels/debugArena";
import { getLanguage, setLanguage, t } from "../i18n";
import { loadAssets } from "./assets";
import { TempleScene } from "./scene";
import { Overlay } from "./overlay";
import { VIEW, position } from "./view";
import { platform } from "../platform";
import type { PlatformHost, RunEndReason } from "../platform/types";
import { totalItemCount } from "../core/inventory";
import { getChallengeBestScore, getLevelRecord } from "../core/progress";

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
const TRAINING_ACTIONS = [
  "start",
  "next",
  "replay",
  "reset",
  "practice",
  "home",
  "court",
  "language",
  "sound",
];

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
  private hub?: PixiSanctuary;
  private hud?: PixiGameUI;
  private readyMs = 0;
  private last = 0;
  private paused = false;
  private replay?: (step: number) => void;
  private toastEnd = 0;
  private toastMessage = "";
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
  private mapExpandedState = false;
  /** Offscreen Canvas2D map sources used as Pixi textures (never in the DOM). */
  private markersCanvas = document.createElement("canvas");
  private mapCanvas = document.createElement("canvas");
  readonly platformHost: PlatformHost = {
    setAdPaused: (paused: boolean) => this.setAdPaused(paused),
  };

  async start(root: HTMLElement) {
    // The only stylesheet kept for the player interface. Everything else the
    // player sees is drawn by PixiJS.
    await import("./pixi-base.css");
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
      const { PixiSanctuary } = await import("./pixi/PixiSanctuary");
      this.hub = new PixiSanctuary(
        c,
        (seed?: number) => this.depart(seed),
        () => this.changeLanguage(),
        (id: Trial) => this.beginTrial(id),
        this.audio,
        this.preferences,
        (temple: Temple, role: GuardianId) => this.scene.guardianPortrait(temple, role),
      );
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
    });
    // Three restores its renderer first. Rebuild transient framebuffers and
    // redraw the paused game, leaving the player's next move to them.
    canvas.addEventListener("webglcontextrestored", () => {
      this.scene.restoreGraphics();
      this.lost = false;
      this.resize();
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
    const { PixiGameUI } = await import("./pixi/PixiGameUI");
    this.hud = new PixiGameUI(
      {
        onAction: (action) => this.hudAction(action),
        hold: (id, dir) => this.press(id, dir, performance.now()),
        release: (id) => this.release(id, performance.now()),
        cast: (slot) => this.cast(slot),
        drop: (slot) => this.drop(slot),
      },
      () => this.hudState(),
    );
    await this.hud.init();
    this.hud.bind(el("temple"), this.markersCanvas, this.mapCanvas);
    // Read-only hooks for browser smoke tests (the player interface itself is
    // the Pixi canvas; no hidden HUD DOM is created).
    (window as unknown as Record<string, unknown>).__temple = {
      tile: () => this.game.player.tile.x + "," + this.game.player.tile.y,
    };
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

  private async changeLanguage() {
    const inHub = this.hub?.open;
    await setLanguage(getLanguage() === "en" ? "zh-CN" : "en");
    if (this.campaign) {
      this.campaign.data.language = getLanguage();
      this.campaign.store.write();
    }
    document.title = t("scene.title");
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
    el("temple").className = this.game.difficulty;
    this.toastEnd = 0;
    this.setMap(false);
    this.resize();
    this.pause(this.intro);
  }

  private lessonAction(action: string) {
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
        void this.changeLanguage();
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
      case "court": {
        this.audio.stop();
        this.paused = true;
        this.inputs.clear();
        this.training = undefined;
        this.readyMs = 0;
        this.setMap(false);
        if (action === "home") this.hub!.show();
        else this.hub!.showCourt(s.trial === "escape" && s.state === "complete" ? t("training.ready") : "");
        break;
      }
    }
  }

  private updateLesson() {
    const s = this.training!;
    if (s.state === "complete") this.campaign!.recordTraining(trials.indexOf(s.trial));
    if (s.state !== "playing") this.pause(true);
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
    const canvas = root.querySelector<HTMLCanvasElement>("#world");
    root.innerHTML = `<main id="temple" class="${this.game.difficulty}"><canvas id="world"></canvas></main>`;
    if (canvas) el("world").replaceWith(canvas);
    document.title = t("scene.title");
    this.overlay = new Overlay(this.mapCanvas, this.markersCanvas);
    this.toastEnd = 0;
    this.toastMessage = "";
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
    this.resetScene();
  }

  private resetScene() {
    this.readyMs = this.replay ? 0 : READY_MS;
    el("temple").className = this.game.difficulty;
    this.setMap(false);
    this.toastEnd = 0;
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
    this.markersCanvas.width = w;
    this.markersCanvas.height = h;
    this.scene.resize(
      w,
      h,
      this.game.difficulty === "challenge" ? VIEW.challengeAspect : w / h,
      this.game.training,
    );
    this.paint(0);
  };

  private get mapExpanded() {
    return this.mapExpandedState;
  }

  private setMap(expanded: boolean) {
    this.mapExpandedState = expanded;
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
    if (this.paused && !s) this.campaign?.checkpoint(g, true);
    if (this.paused) this.setMap(false);
    if (s && !this.paused) this.intro = false;
    this.last = performance.now();
    this.frames = 0;
    this.sampleStart = this.last;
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
    this.toastMessage = message;
    this.toastEnd = performance.now() + 1300;
  }
  private feedback(event: Signal) {
    this.scene.signal(event);
    this.audio.cue(event, this.game);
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
    if (world) {
      for (const event of this.signals.poll(g)) this.feedback(event);
      this.audio.update(g);
    }
    this.scene.draw(g, this.replay ? 0 : dt);
    const canLock = g.inventory.some((s) => s.type === "phase" || s.type === "petrify");
    const target = canLock ? g.lockTarget(this.visible) : null;
    this.overlay.draw(g, this.scene.view, target, this.mapExpanded, this.preferences);
  }

  /** Plain snapshot consumed by PixiGameUI every tick. */
  private hudState(): HudState {
    const g = this.game;
    const world = worldFor(g.level.theme);
    const expedition = !!world && world !== "training";
    const training = this.training;
    const owned = g.relicAcquiredThisRun || g.relicAlreadyObtained;
    const relicWorld = owned ? (world ?? "training") : "";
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
    const seconds = Math.floor(g.elapsedSeconds);
    const now = performance.now();
    const slots = Array.from({ length: g.itemSlotsLimit }, (_, i) => {
      const stack = g.inventory[i];
      return {
        icon: stack?.type ?? "",
        label: stack ? t("item." + stack.type + ".short") : "",
        count: stack ? String(stack.count) : "",
        grade: stack ? "ⅠⅡⅢⅣⅤ"[stack.grade] : "",
        gradeNum: stack?.grade ?? 0,
        disabled: !stack,
      };
    });
    const hammerReady = g.guardians.some(
      (h) =>
        (h.condition === "chaos" || h.condition === "petrify") &&
        Math.abs(g.player.tile.x - h.tile.x) + Math.abs(g.player.tile.y - h.tile.y) <= 1,
    );
    let menu: HudMenuState | null = null;
    if (this.paused && !training && !this.hub?.open) {
      const result = g.result;
      const buttons: HudMenuItem[] = [];
      if (this.campaign) {
        if (!result) buttons.push({ id: "resume", label: t("scene.resume"), style: "primary" });
        buttons.push({ id: "retry", label: t("hub.retry") });
        if (g.difficulty === "challenge") buttons.push({ id: "fresh", label: t("hub.new") });
        buttons.push({ id: "return", label: t(result ? "hub.back" : "hub.abandon") });
        if (world) buttons.push({ id: "sound", label: t(this.audio.enabled ? "scene.soundOn" : "scene.soundOff") });
      } else {
        if (!result) buttons.push({ id: "resume", label: t("scene.resume"), style: "primary" });
        buttons.push({ id: "retry", label: t("debug.retrySameSeed") });
        for (const d of ["normal", "hard", "challenge"] as const) {
          buttons.push({ id: "new:" + d, label: t("debug.newRun") + " · " + t("difficulty." + d) });
        }
        buttons.push({ id: "watch-clear", label: t("debug.replayClear") });
        buttons.push({ id: "watch-fail", label: t("debug.replayFail") });
        buttons.push({ id: "language", label: getLanguage() === "en" ? "简体中文" : "English" });
        if (world) buttons.push({ id: "sound", label: t(this.audio.enabled ? "scene.soundOn" : "scene.soundOff") });
        buttons.push({ id: "back", label: t("hub.back") });
      }
      menu = {
        caption: t("scene.title"),
        heading: result ? t("runStatus." + g.status) : t("debug.paused"),
        summary: result
          ? t("debug.resultSummary", {
              status: t("difficulty." + g.difficulty),
              stars: result.stars,
              score: Math.round(result.score),
              border: t("border." + result.border),
            })
          : t("debug.seedValue", { seed: g.seed }),
        warning: this.campaign?.store.warning ? t("hub." + this.campaign.store.warning) : "",
        lines: result && this.campaign ? this.breakdownLines(result, this.campaign) : [],
        buttons,
      };
    }
    let lesson: HudState["lesson"] = null;
    let trainingModal: HudState["trainingModal"] = null;
    if (training) {
      if (training.trial === "craft") {
        if (training.state === "playing" && !this.paused && !this.intro) {
          trainingModal = practiceBenchState(training);
        } else if (this.paused) {
          trainingModal = lessonMenuState(training, this.intro, this.audio.enabled);
        }
      } else if (this.paused) {
        trainingModal = lessonMenuState(training, this.intro, this.audio.enabled);
      } else {
        lesson = lessonHudState(training);
      }
    }
    return {
      score: String(Math.round(g.currentScore)).padStart(5, "0"),
      coins: g.totalCoins - g.coins.size + "/" + g.totalCoins,
      gems: g.level.gemSpawns.length - g.remainingGems + "/" + g.level.gemSpawns.length,
      relicWorld,
      dolls: g.finalFrenzy ? 0 : g.player.dolls,
      totalDolls: 2,
      place: t(expedition ? "temple." + world : "scene.title"),
      objective: t(g.finalFrenzy ? "debug.frenzyActive" : g.keyHeld ? "scene.wall" : "scene.collect"),
      effects: buffs.filter(Boolean).join("  ·  "),
      mode: this.replay ? t("debug.replaying") : t("difficulty." + g.difficulty),
      clock:
        String(Math.floor(seconds / 60)).padStart(2, "0") + ":" + String(seconds % 60).padStart(2, "0"),
      seed: t("debug.seedValue", { seed: g.seed }),
      mapLegend: `${t("scene.remaining")} · ${t("debug.coins")} ${g.coins.size} · ${t("debug.gems")} ${g.remainingGems} · ${t("debug.guardians")}`,
      trainingMode: !!training,
      trainingTrial: training?.trial ?? "",
      mapExpanded: this.mapExpanded,
      theme: g.level.theme,
      slots,
      hammer: {
        disabled: g.hammerCooldownRemaining > 0,
        cooldown: g.hammerCooldownRemaining > 0 ? g.hammerCooldownRemaining.toFixed(1) : "",
        ready: hammerReady,
      },
      pressedDir: g.player.heldDirection ?? undefined,
      toast: { visible: now <= this.toastEnd && this.toastMessage !== "", text: this.toastMessage },
      countdown: {
        visible: !this.paused && this.readyMs > 0,
        digit: String(Math.ceil(this.readyMs / 1000)),
        progress: Math.max(0, Math.min(1, 1 - this.readyMs / READY_MS)),
      },
      menu,
      lesson,
      trainingModal,
      graphicsLost: this.lost,
    };
  }

  private breakdownLines(r: RunResult, c: Campaign): string[] {
    const won = r.status === "cleared";
    const best =
      r.difficulty === "challenge"
        ? getChallengeBestScore(c.data.progress, r.levelId, r.seed)
        : getLevelRecord(c.data.progress, r.difficulty, r.levelId).bestScore;
    const lines = [
      `${t("debug.coins")} ${Math.round(r.coinScore)}`,
      `${t("debug.gems")} ${Math.round(r.gemScore)}`,
      `${t("hub.shatter")} ${Math.round(r.shatterScore)}`,
      `${t("debug.relic")} ${Math.round(r.relicScore)}`,
    ];
    if (r.difficulty === "challenge") {
      lines.push(`${t("hub.time")} ${Math.round(r.timeBonus)}`, `${t("hub.safe")} ${Math.round(r.noDamageBonus)}`);
    }
    const header =
      `${t("debug.seedValue", { seed: r.seed })} · ${r.elapsedSeconds.toFixed(2)}s` +
      (best ? ` · ${t("hub.best")} ${Math.round(best)}` : "");
    const stars = [
      ["clear", won],
      ["noDoll", !r.usedDoll],
      ["kill", r.killBeforeFrenzy],
    ]
      .map(([key, on]) => (won && on ? "★ " : "☆ ") + t("hub." + String(key)))
      .join(" · ");
    const loot = won
      ? t("hub.returned", { n: totalItemCount(r.remainingItems) })
      : t("hub.lost") + (r.keyConsumed ? " " + t("hub.keyLost") : "");
    return [header, stars, loot, ...lines];
  }

  /** Routes Pixi button/action ids back into the campaign/training logic. */
  private hudAction(action: string) {
    if (this.training && TRAINING_ACTIONS.includes(action)) {
      this.lessonAction(action);
      return;
    }
    switch (action) {
      case "pause":
        this.pause(true);
        break;
      case "resume":
        this.pause(false);
        break;
      case "mallet":
        this.hammer();
        break;
      case "atlas":
        this.setMap(!this.mapExpanded);
        break;
      case "retry":
        if (this.campaign) this.depart(this.game.seed);
        else this.newGame(this.game.difficulty, this.game.seed);
        break;
      case "fresh":
        if (this.campaign) this.depart();
        break;
      case "new":
        this.newGame(this.game.difficulty);
        break;
      case "new:normal":
      case "new:hard":
      case "new:challenge":
        this.newGame(action.slice(4) as Difficulty);
        break;
      case "watch-clear":
        this.newGame("normal", REPLAY_SEED, "cleared");
        break;
      case "watch-fail":
        this.newGame("normal", REPLAY_SEED, "failed");
        break;
      case "return":
        if (!this.campaign || this.departing) break;
        if (!this.leave()) break;
        this.audio.stop();
        this.hub!.show();
        break;
      case "back":
        location.href = location.pathname;
        break;
      case "language":
        void this.changeLanguage();
        break;
      case "sound":
        this.audio.toggle();
        break;
      case "reload":
        location.reload();
        break;
    }
  }
}
