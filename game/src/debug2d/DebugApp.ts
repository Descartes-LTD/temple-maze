/**
 * Canvas 2D rule debugger, loaded only through `?mode=2d`.
 *
 * It intentionally uses the all-visible targeting stub so every rule can be
 * exercised without camera/LOS concerns, and keeps its run in memory only.
 * The 3D TempleApp owns the production/campaign flow.
 */
import {
  GRADE_KEYS,
  GUARDIAN_CONFIG,
  ITEM_DESC_KEYS,
  ITEM_NAME_KEYS,
  pickRunSeed,
} from "../core/config";
import { GameEngine } from "../core/engine";
import { DIRECTION_DELTA } from "../core/grid";
import type { Direction, Difficulty, ItemType, Point } from "../core/types";
import { createChallengeLevel, debugArena } from "../data/levels/debugArena";
import { getLanguage, setLanguage, t, type SupportedLanguage } from "../i18n";
import { createReplay, REPLAY_SEED, type ReplayEnding } from "./replay";

const KEY_TO_DIRECTION: Record<string, Direction> = {
  ArrowUp: "up",
  ArrowDown: "down",
  ArrowLeft: "left",
  ArrowRight: "right",
  w: "up",
  s: "down",
  a: "left",
  d: "right",
};

const ITEM_COLORS: Record<ItemType, string> = {
  phase: "#a78bfa",
  trap: "#d08a4a",
  petrify: "#9ca3af",
  speed: "#67d7ff",
  lightFoot: "#93dc5c",
  smoke: "#a8a29e",
};

const GEM_COLORS = ["#6ee7b7", "#60a5fa", "#f2c14e"];

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function parseTileKey(key: string): Point {
  const [x, y] = key.split(",").map(Number);
  return { x: x as number, y: y as number };
}

interface ToastMessage {
  key: string;
  params?: Record<string, unknown>;
  until: number;
}

export class DebugApp {
  private readonly root: HTMLElement;
  private canvas!: HTMLCanvasElement;
  private ctx!: CanvasRenderingContext2D;
  private engine!: GameEngine;
  private currentDifficulty: Difficulty = "normal";
  private currentSeed = 0;
  private lastFrame: number | null = null;
  private paused = false;
  private replay?: (step: number) => void;

  private difficultySelect!: HTMLSelectElement;
  private languageSelect!: HTMLSelectElement;
  private newRunButton!: HTMLButtonElement;
  private retrySeedButton!: HTMLButtonElement;
  private resultEl!: HTMLDivElement;
  private hammerEl!: HTMLButtonElement;
  private itemsEl!: HTMLDivElement;
  private guardiansEl!: HTMLDivElement;
  private toastEl!: HTMLParagraphElement;
  private seedEl!: HTMLParagraphElement;
  private playerTileEl!: HTMLParagraphElement;

  private statusEl!: HTMLElement;
  private timeEl!: HTMLElement;
  private scoreEl!: HTMLElement;
  private coinsEl!: HTMLElement;
  private gemsEl!: HTMLElement;
  private dollsEl!: HTMLElement;
  private keyEl!: HTMLElement;
  private relicEl!: HTMLElement;
  private frenzyEl!: HTMLElement;

  private inventorySignature: string | null = null;
  private guardianSignature: string | null = null;
  private resultSignature: string | null = null;
  private toast: ToastMessage | null = null;

  constructor(root: HTMLElement) {
    this.root = root;
    this.buildDom();
    const context = this.canvas.getContext("2d");
    if (!context) throw new Error("Canvas 2D context is not available");
    this.ctx = context;
    this.bindEvents();
    this.applyStaticText();
    this.renderDifficultyOptions();
    this.languageSelect.value = getLanguage();
    this.startRun("normal");
    requestAnimationFrame(this.frame);
  }

  private buildDom(): void {
    this.root.innerHTML = `
      <div class="tm-app">
        <header class="tm-header">
          <div class="tm-title">
            <h1 data-i18n="app.title"></h1>
            <p data-i18n="app.subtitle"></p>
          </div>
          <div class="tm-toolbar">
            <a class="tm-btn" href="./" data-i18n="scene.title"></a>
            <label><span data-i18n="debug.difficulty"></span>
              <select id="tm-difficulty" aria-label="difficulty"></select>
            </label>
            <label><span data-i18n="debug.language"></span>
              <select id="tm-language" aria-label="language">
                <option value="en">English</option>
                <option value="zh-CN">简体中文</option>
              </select>
            </label>
            <button id="tm-new-run" class="tm-btn" type="button" data-i18n="debug.newRun"></button>
            <button id="tm-retry-seed" class="tm-btn" type="button" data-i18n="debug.retrySameSeed"></button>
            <button id="tm-replay-clear" class="tm-btn" type="button" data-i18n="debug.replayClear"></button>
            <button id="tm-replay-fail" class="tm-btn" type="button" data-i18n="debug.replayFail"></button>
          </div>
        </header>
        <p class="tm-controls" data-i18n="debug.controls"></p>
        <div class="tm-layout">
          <section class="tm-stage">
            <canvas id="tm-canvas"></canvas>
            <div id="tm-result" class="tm-result hidden"></div>
          </section>
          <aside class="tm-side">
            <div class="tm-stats">
              <div><span data-i18n="debug.status"></span><strong id="tm-status"></strong></div>
              <div><span data-i18n="debug.time"></span><strong id="tm-time"></strong></div>
              <div><span data-i18n="debug.score"></span><strong id="tm-score"></strong></div>
              <div><span data-i18n="debug.coins"></span><strong id="tm-coins"></strong></div>
              <div><span data-i18n="debug.gems"></span><strong id="tm-gems"></strong></div>
              <div><span data-i18n="debug.dolls"></span><strong id="tm-dolls"></strong></div>
              <div><span data-i18n="debug.key"></span><strong id="tm-key"></strong></div>
              <div><span data-i18n="debug.relic"></span><strong id="tm-relic"></strong></div>
              <div class="tm-wide"><span data-i18n="debug.frenzy"></span><strong id="tm-frenzy"></strong></div>
            </div>
            <p class="tm-muted" id="tm-seed"></p>
            <p class="tm-muted" id="tm-player-tile"></p>
            <section class="tm-panel">
              <h2 data-i18n="debug.items"></h2>
              <div id="tm-items" class="tm-items"></div>
              <button id="tm-hammer" class="tm-btn tm-hammer" type="button"></button>
            </section>
            <section class="tm-panel">
              <h2 data-i18n="debug.guardians"></h2>
              <div id="tm-guardians" class="tm-guardians"></div>
            </section>
            <p class="tm-note" data-i18n="debug.visibilityNote"></p>
            <p class="tm-toast" id="tm-toast" aria-live="polite"></p>
          </aside>
        </div>
      </div>
    `;

    this.canvas = this.query<HTMLCanvasElement>("#tm-canvas");
    this.difficultySelect = this.query<HTMLSelectElement>("#tm-difficulty");
    this.languageSelect = this.query<HTMLSelectElement>("#tm-language");
    this.newRunButton = this.query<HTMLButtonElement>("#tm-new-run");
    this.retrySeedButton = this.query<HTMLButtonElement>("#tm-retry-seed");
    this.resultEl = this.query<HTMLDivElement>("#tm-result");
    this.hammerEl = this.query<HTMLButtonElement>("#tm-hammer");
    this.itemsEl = this.query<HTMLDivElement>("#tm-items");
    this.guardiansEl = this.query<HTMLDivElement>("#tm-guardians");
    this.toastEl = this.query<HTMLParagraphElement>("#tm-toast");
    this.seedEl = this.query<HTMLParagraphElement>("#tm-seed");
    this.playerTileEl = this.query<HTMLParagraphElement>("#tm-player-tile");

    this.statusEl = this.query<HTMLElement>("#tm-status");
    this.timeEl = this.query<HTMLElement>("#tm-time");
    this.scoreEl = this.query<HTMLElement>("#tm-score");
    this.coinsEl = this.query<HTMLElement>("#tm-coins");
    this.gemsEl = this.query<HTMLElement>("#tm-gems");
    this.dollsEl = this.query<HTMLElement>("#tm-dolls");
    this.keyEl = this.query<HTMLElement>("#tm-key");
    this.relicEl = this.query<HTMLElement>("#tm-relic");
    this.frenzyEl = this.query<HTMLElement>("#tm-frenzy");
  }

  private query<T extends HTMLElement>(selector: string): T {
    const element = this.root.querySelector<T>(selector);
    if (!element) throw new Error(`Missing debug UI element: ${selector}`);
    return element;
  }

  private applyStaticText(): void {
    document.title = t("app.title");
    for (const element of this.root.querySelectorAll<HTMLElement>("[data-i18n]")) {
      const key = element.dataset.i18n;
      if (key) element.textContent = t(key);
    }
  }

  private renderDifficultyOptions(): void {
    const difficulties: Difficulty[] = ["normal", "hard", "challenge"];
    this.difficultySelect.innerHTML = "";
    for (const difficulty of difficulties) {
      const option = document.createElement("option");
      option.value = difficulty;
      option.textContent = t(`difficulty.${difficulty}`);
      this.difficultySelect.append(option);
    }
    this.difficultySelect.value = this.currentDifficulty;
  }

  private bindEvents(): void {
    this.query<HTMLButtonElement>("#tm-replay-clear").addEventListener("click", () =>
      this.startRun("normal", REPLAY_SEED, "cleared"));
    this.query<HTMLButtonElement>("#tm-replay-fail").addEventListener("click", () =>
      this.startRun("normal", REPLAY_SEED, "failed"));
    this.newRunButton.addEventListener("click", () => this.startRun(this.currentDifficulty));
    this.retrySeedButton.addEventListener("click", () =>
      this.startRun(this.currentDifficulty, this.currentSeed),
    );
    this.difficultySelect.addEventListener("change", () => {
      const difficulty = this.difficultySelect.value as Difficulty;
      this.difficultySelect.blur();
      this.startRun(difficulty);
    });
    this.languageSelect.addEventListener("change", () => {
      const language = this.languageSelect.value as SupportedLanguage;
      this.languageSelect.blur();
      void this.changeLanguage(language);
    });

    this.itemsEl.addEventListener("click", (event) => {
      const target = event.target;
      if (!(target instanceof HTMLElement)) return;
      const button = target.closest<HTMLElement>("[data-slot]");
      if (!button) return;
      const slot = Number(button.dataset.slot);
      if (Number.isInteger(slot)) {
        this.advanceTo(event.timeStamp);
        this.useItemSlot(slot);
      }
    });

    this.hammerEl.addEventListener("click", (event) => {
      this.advanceTo(event.timeStamp);
      this.useHammer();
    });

    this.resultEl.addEventListener("click", (event) => {
      const target = event.target;
      if (!(target instanceof HTMLElement)) return;
      if (target.closest('[data-action="restart"]')) {
        this.startRun(this.currentDifficulty);
      }
    });

    window.addEventListener("keydown", (event) => this.onKeyDown(event));
    window.addEventListener("keyup", (event) => this.onKeyUp(event));
    window.addEventListener("blur", () => this.setPaused(true));
    window.addEventListener("focus", () => this.setPaused(document.hidden));
    document.addEventListener("visibilitychange", () => {
      this.setPaused(document.hidden || !document.hasFocus());
    });
  }

  private setPaused(paused: boolean): void {
    if (paused === this.paused) return;
    this.paused = paused;
    const held = this.engine.player.heldDirection;
    if (paused && held && !this.replay) this.engine.releaseDirection(held);
    this.lastFrame = performance.now();
  }

  private async changeLanguage(language: SupportedLanguage): Promise<void> {
    await setLanguage(language);
    this.renderDifficultyOptions();
    this.applyStaticText();
    this.languageSelect.value = getLanguage();
    this.refreshHud(true);
  }

  private startRun(difficulty: Difficulty, seedOverride?: number, ending?: ReplayEnding): void {
    this.currentDifficulty = difficulty;
    this.difficultySelect.value = difficulty;
    const seed = seedOverride ?? pickRunSeed(Math.random);
    this.currentSeed = seed;
    // Normal/Hard use the frozen curated map; Challenge generates a fresh
    // large maze from the run seed (retry with the same seed replays it).
    const level = difficulty === "challenge" ? createChallengeLevel(seed) : debugArena;
    this.engine = new GameEngine(level, { difficulty, seed });
    this.replay = ending ? createReplay(this.engine, ending) : undefined;
    this.hammerEl.disabled = !!this.replay;
    this.lastFrame = performance.now();
    this.toast = null;
    this.inventorySignature = null;
    this.guardianSignature = null;
    this.resultSignature = null;
    this.refreshHud(true);
  }

  private setToast(key: string, params?: Record<string, unknown>): void {
    this.toast = { key, params, until: performance.now() + 1800 };
  }

  private useItemSlot(slotIndex: number): void {
    const engine = this.engine;
    const stack = engine.inventory[slotIndex];
    if (!stack) return;
    const used = engine.useItem(slotIndex, () => true);
    if (used) {
      this.setToast("debug.itemUsed", { item: t(ITEM_NAME_KEYS[stack.type]) });
    } else if (stack.type === "phase" || stack.type === "petrify") {
      this.setToast("debug.noTarget");
    }
    this.refreshHud(true);
  }

  private useHammer(): void {
    const engine = this.engine;
    const ok = engine.useHammer();
    if (!ok && engine.hammerCooldownRemaining > 0) {
      this.setToast("debug.hammerCooldown");
    }
    this.refreshHud(true);
  }

  private isFormTarget(target: EventTarget | null): boolean {
    return (
      target instanceof HTMLSelectElement ||
      target instanceof HTMLInputElement ||
      target instanceof HTMLTextAreaElement
    );
  }

  private directionFromEvent(event: KeyboardEvent): Direction | null {
    const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
    return KEY_TO_DIRECTION[key] ?? null;
  }

  private slotFromEvent(event: KeyboardEvent): number | null {
    const match = /^(?:Digit|Numpad)([1-9])$/.exec(event.code);
    return match ? Number(match[1]) - 1 : null;
  }

  private onKeyDown(event: KeyboardEvent): void {
    if (this.paused || this.isFormTarget(event.target)) return;
    this.advanceTo(event.timeStamp);
    if (this.replay && event.key.toLowerCase() !== "r") {
      if (this.directionFromEvent(event)) event.preventDefault();
      return;
    }
    const direction = this.directionFromEvent(event);
    if (direction) {
      event.preventDefault();
      if (!event.repeat) this.engine.pressDirection(direction);
      return;
    }
    const slot = this.slotFromEvent(event);
    if (slot !== null) {
      event.preventDefault();
      if (!event.repeat) this.useItemSlot(slot);
      return;
    }
    const key = event.key.toLowerCase();
    if (key === "e") {
      event.preventDefault();
      if (!event.repeat) this.useHammer();
      return;
    }
    if (key === "r") {
      event.preventDefault();
      if (!event.repeat) this.startRun(this.currentDifficulty);
    }
  }

  private onKeyUp(event: KeyboardEvent): void {
    if (this.replay) return;
    const direction = this.directionFromEvent(event);
    if (!direction) return;
    this.advanceTo(event.timeStamp);
    this.engine.releaseDirection(direction);
  }

  // Split frames at input timestamps so a key never applies retroactively.
  private advanceTo(now: number): void {
    if (this.paused || (this.lastFrame !== null && now <= this.lastFrame)) return;
    const dt = this.lastFrame === null ? 0 : (now - this.lastFrame) / 1000;
    this.lastFrame = now;
    if (this.engine.status === "playing") this.engine.tick(this.replay ? dt * 8 : dt, this.replay);
  }

  private readonly frame = (now: number): void => {
    this.advanceTo(now);
    this.draw();
    this.refreshHud();
    requestAnimationFrame(this.frame);
  };

  // ---------------------------------------------------------------------------
  // HUD
  // ---------------------------------------------------------------------------

  private refreshHud(force = false): void {
    const engine = this.engine;
    const now = performance.now();

    this.statusEl.textContent = this.paused ? t("debug.paused")
      : this.replay && engine.status === "playing" ? t("debug.replaying")
      : t(`runStatus.${engine.status}`);
    this.timeEl.textContent = `${engine.elapsedSeconds.toFixed(2)}s`;
    this.scoreEl.textContent = String(engine.currentScore);
    this.coinsEl.textContent = `${engine.totalCoins - engine.coins.size}/${engine.totalCoins}`;
    const totalGems = engine.level.gemSpawns.length;
    this.gemsEl.textContent = `${totalGems - engine.remainingGems}/${totalGems}`;
    this.dollsEl.textContent = String(engine.player.dolls);
    this.keyEl.textContent = engine.keyHeld ? t("debug.keyHeld") : t("debug.keyNone");
    this.relicEl.textContent =
      engine.relicAlreadyObtained || engine.relicAcquiredThisRun
        ? t("debug.relicObtained")
        : t("debug.relicNotObtained");
    this.frenzyEl.textContent = engine.finalFrenzy ? t("debug.frenzyActive") : "—";
    this.seedEl.textContent = t("debug.seedValue", { seed: engine.seed });
    this.playerTileEl.textContent = t("debug.playerTile", {
      tile: `${engine.player.tile.x},${engine.player.tile.y}`,
    });

    const hammerSuffix =
      engine.hammerCooldownRemaining > 0 ? ` (${engine.hammerCooldownRemaining.toFixed(1)}s)` : "";
    this.hammerEl.textContent = `${t("debug.hammer")} ${t("debug.hammerHint")}${hammerSuffix}`;

    const inventorySignature = JSON.stringify(engine.inventory);
    if (force || inventorySignature !== this.inventorySignature) {
      this.inventorySignature = inventorySignature;
      this.renderInventory();
    }

    const guardianSignature = engine.guardians
      .map((guardian) => `${guardian.behavior}:${guardian.condition}`)
      .join("|");
    if (force || guardianSignature !== this.guardianSignature) {
      this.guardianSignature = guardianSignature;
      this.renderGuardians();
    }

    const resultSignature = `${engine.status}|${engine.result?.stars ?? ""}|${engine.result?.border ?? ""}|${engine.result?.score ?? ""}|${getLanguage()}`;
    if (force || resultSignature !== this.resultSignature) {
      this.resultSignature = resultSignature;
      this.renderResult();
    }

    if (this.toast && now > this.toast.until) this.toast = null;
    this.toastEl.textContent = this.toast ? t(this.toast.key, this.toast.params) : "";
  }

  private renderInventory(): void {
    const engine = this.engine;
    this.itemsEl.replaceChildren();

    if (engine.inventory.length === 0) {
      const empty = document.createElement("p");
      empty.className = "tm-muted";
      empty.textContent = t("debug.noItems");
      this.itemsEl.append(empty);
      return;
    }

    engine.inventory.forEach((stack, index) => {
      const button = document.createElement("button");
      button.type = "button";
      button.disabled = !!this.replay;
      button.className = "tm-item-slot";
      button.dataset.slot = String(index);
      button.title = t(ITEM_DESC_KEYS[stack.type]);

      const keyBadge = document.createElement("span");
      keyBadge.className = "tm-slot-key";
      keyBadge.textContent = String(index + 1);
      const label = document.createElement("span");
      const grade = t(GRADE_KEYS[stack.grade] ?? "grade.crude");
      label.textContent = `${grade} ${t(ITEM_NAME_KEYS[stack.type])} ×${stack.count}`;

      button.append(keyBadge, label);
      this.itemsEl.append(button);
    });
  }

  private renderGuardians(): void {
    this.guardiansEl.replaceChildren();
    const engine = this.engine;

    for (const guardian of engine.guardians) {
      const row = document.createElement("div");
      row.className = "tm-guardian";

      const dot = document.createElement("span");
      dot.className = "tm-guardian-dot";
      dot.style.backgroundColor = GUARDIAN_CONFIG[guardian.id].color;

      const name = document.createElement("span");
      name.className = "tm-guardian-name";
      name.textContent = t(GUARDIAN_CONFIG[guardian.id].nameKey);

      const state = document.createElement("span");
      state.className = "tm-guardian-state";
      state.textContent =
        guardian.condition !== "normal"
          ? t(`condition.${guardian.condition}`)
          : guardian.behavior === "frenzy"
            ? t("behavior.frenzy")
            : t(`behavior.${guardian.behavior}`);

      row.append(dot, name, state);
      this.guardiansEl.append(row);
    }
  }

  private renderResult(): void {
    const engine = this.engine;
    if (engine.status === "playing" || !engine.result) {
      this.resultEl.classList.add("hidden");
      this.resultEl.replaceChildren();
      return;
    }

    const result = engine.result;
    const status = t(`runStatus.${result.status}`);
    const border = t(`border.${result.border}`);
    this.resultEl.classList.remove("hidden");
    this.resultEl.innerHTML = `
      <div class="tm-result-card">
        <p class="tm-result-line">${escapeHtml(
          t("debug.resultSummary", {
            status,
            stars: result.stars,
            border,
            score: result.score,
          }),
        )}</p>
        <p class="tm-muted">${escapeHtml(t("debug.restartHint"))}</p>
        <button class="tm-btn" type="button" data-action="restart">${escapeHtml(t("debug.newRun"))}</button>
      </div>
    `;
  }

  // ---------------------------------------------------------------------------
  // Canvas drawing
  // ---------------------------------------------------------------------------

  private draw(): void {
    const engine = this.engine;
    const canvas = this.canvas;
    const ctx = this.ctx;
    const rect = canvas.getBoundingClientRect();
    if (rect.width < 2 || rect.height < 2) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const pixelWidth = Math.max(1, Math.round(rect.width * dpr));
    const pixelHeight = Math.max(1, Math.round(rect.height * dpr));
    if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
      canvas.width = pixelWidth;
      canvas.height = pixelHeight;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, rect.width, rect.height);

    const grid = engine.level.grid;
    const width = grid[0]?.length ?? 0;
    const height = grid.length;
    const padding = 16;
    const cell = Math.min((rect.width - padding * 2) / width, (rect.height - padding * 2) / height);
    if (cell <= 0) return;
    const mapWidth = cell * width;
    const mapHeight = cell * height;
    const originX = (rect.width - mapWidth) / 2;
    const originY = (rect.height - mapHeight) / 2;

    const toPixel = (x: number, y: number): { x: number; y: number } => ({
      x: originX + (x + 0.5) * cell,
      y: originY + (y + 0.5) * cell,
    });

    ctx.fillStyle = "#0d0a07";
    ctx.fillRect(0, 0, rect.width, rect.height);

    // floor and walls
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const char = grid[y]?.[x];
        const px = originX + x * cell;
        const py = originY + y * cell;
        if (char === "#") {
          ctx.fillStyle = "#3f3327";
          ctx.fillRect(px, py, cell - 1, cell - 1);
          ctx.fillStyle = "rgba(255,255,255,0.035)";
          ctx.fillRect(px, py, cell - 1, Math.max(2, cell * 0.12));
        } else {
          ctx.fillStyle = "#1d1812";
          ctx.fillRect(px, py, cell - 1, cell - 1);
          ctx.strokeStyle = "rgba(255,255,255,0.025)";
          ctx.lineWidth = 1;
          ctx.strokeRect(px + 0.5, py + 0.5, cell - 2, cell - 2);
        }
      }
    }

    // altars
    engine.level.altars.forEach((altar, index) => {
      const guardian = engine.guardians[index];
      if (!guardian) return;
      const center = toPixel(altar.x, altar.y);
      const color = GUARDIAN_CONFIG[guardian.id].color;
      ctx.beginPath();
      ctx.arc(center.x, center.y, cell * 0.33, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(0,0,0,0.45)";
      ctx.fill();
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = color;
      ctx.font = `600 ${Math.max(10, cell * 0.3)}px system-ui, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(t(GUARDIAN_CONFIG[guardian.id].shortKey), center.x, center.y + 0.5);
    });

    // exit gates
    engine.level.exitGates.forEach((gate, index) => {
      const center = toPixel(gate.x, gate.y);
      const selected = engine.exitOpen && engine.exitGateIndex === index;
      const size = cell * 0.52;
      ctx.fillStyle = selected ? "rgba(76, 217, 123, 0.28)" : "rgba(0,0,0,0.28)";
      ctx.fillRect(center.x - size / 2, center.y - size / 2, size, size);
      ctx.strokeStyle = selected ? "#52d273" : "#6f5a3d";
      ctx.lineWidth = selected ? 2 : 1;
      ctx.strokeRect(center.x - size / 2, center.y - size / 2, size, size);
      ctx.beginPath();
      ctx.moveTo(center.x - size * 0.2, center.y + size * 0.32);
      ctx.lineTo(center.x - size * 0.2, center.y - size * 0.32);
      ctx.lineTo(center.x + size * 0.22, center.y - size * 0.32);
      ctx.strokeStyle = selected ? "#b9f7c8" : "#6f5a3d";
      ctx.stroke();
    });

    // active hidden wall + guide light
    if (engine.hiddenWallTile) {
      const center = toPixel(engine.hiddenWallTile.x, engine.hiddenWallTile.y);
      const pulse = 0.55 + 0.25 * Math.sin(engine.elapsedSeconds * 6);
      ctx.save();
      ctx.strokeStyle = engine.keyHeld ? `rgba(255, 210, 102, ${pulse})` : "rgba(180, 120, 255, 0.35)";
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 3]);
      ctx.strokeRect(center.x - cell * 0.34, center.y - cell * 0.34, cell * 0.68, cell * 0.68);
      ctx.restore();
      if (engine.keyHeld) {
        ctx.beginPath();
        ctx.arc(center.x, center.y, cell * 0.2, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(255, 210, 102, ${pulse})`;
        ctx.fill();
      }
    }

    // key
    if (engine.keyTile) {
      const center = toPixel(engine.keyTile.x, engine.keyTile.y);
      ctx.beginPath();
      ctx.arc(center.x - cell * 0.08, center.y, cell * 0.16, 0, Math.PI * 2);
      ctx.strokeStyle = "#ffd166";
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(center.x + cell * 0.05, center.y);
      ctx.lineTo(center.x + cell * 0.32, center.y);
      ctx.moveTo(center.x + cell * 0.24, center.y);
      ctx.lineTo(center.x + cell * 0.24, center.y + cell * 0.12);
      ctx.stroke();
    }

    // traps
    for (const trap of engine.traps) {
      const center = toPixel(trap.tile.x, trap.tile.y);
      ctx.beginPath();
      ctx.arc(center.x, center.y, cell * 0.16, 0, Math.PI * 2);
      ctx.strokeStyle = "#ff9f43";
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(center.x - cell * 0.08, center.y);
      ctx.lineTo(center.x + cell * 0.08, center.y);
      ctx.moveTo(center.x, center.y - cell * 0.08);
      ctx.lineTo(center.x, center.y + cell * 0.08);
      ctx.stroke();
    }

    // smokes
    for (const smoke of engine.smokes) {
      const center = toPixel(smoke.tile.x, smoke.tile.y);
      ctx.beginPath();
      ctx.arc(center.x, center.y, cell * 0.46, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(180, 180, 190, 0.22)";
      ctx.fill();
      ctx.strokeStyle = "rgba(220, 220, 230, 0.35)";
      ctx.stroke();
    }

    // coins
    ctx.fillStyle = "#f7c948";
    for (const key of engine.coins) {
      const point = parseTileKey(key);
      const center = toPixel(point.x, point.y);
      ctx.beginPath();
      ctx.arc(center.x, center.y, Math.max(2, cell * 0.1), 0, Math.PI * 2);
      ctx.fill();
    }

    // gems (diamond shapes)
    for (const [key, grade] of engine.gems.entries()) {
      const point = parseTileKey(key);
      const center = toPixel(point.x, point.y);
      const size = cell * (grade === 2 ? 0.26 : grade === 1 ? 0.21 : 0.17);
      ctx.save();
      ctx.translate(center.x, center.y);
      ctx.rotate(Math.PI / 4);
      ctx.fillStyle = GEM_COLORS[grade] ?? "#ffffff";
      ctx.fillRect(-size / 2, -size / 2, size, size);
      ctx.restore();
    }

    // item stands
    for (const [key, stand] of engine.itemStands.entries()) {
      const point = parseTileKey(key);
      const center = toPixel(point.x, point.y);
      const size = cell * 0.54;
      ctx.fillStyle = ITEM_COLORS[stand.type];
      ctx.fillRect(center.x - size / 2, center.y - size / 2, size, size);
      ctx.strokeStyle = stand.reward ? "#ffb13c" : "rgba(0,0,0,0.5)";
      ctx.lineWidth = stand.reward ? 2 : 1;
      ctx.strokeRect(center.x - size / 2, center.y - size / 2, size, size);
      ctx.fillStyle = "#1b140d";
      ctx.font = `700 ${Math.max(9, cell * 0.3)}px system-ui, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const label = t(ITEM_NAME_KEYS[stand.type]).slice(0, 1);
      ctx.fillText(label, center.x, center.y + 0.5);
    }

    const visualPosition = (entity: { tile: Point; moveDir: Direction | null; stepAcc: number }) => {
      let x = entity.tile.x;
      let y = entity.tile.y;
      if (entity.moveDir) {
        const delta = DIRECTION_DELTA[entity.moveDir];
        const progress = Math.min(1, entity.stepAcc);
        x += delta.x * progress;
        y += delta.y * progress;
      }
      return toPixel(x, y);
    };

    // footstep radius
    const noiseRadius = engine.playerNoiseRadius;
    if (noiseRadius > 0) {
      const center = visualPosition(engine.player);
      ctx.beginPath();
      ctx.arc(center.x, center.y, noiseRadius * cell, 0, Math.PI * 2);
      ctx.strokeStyle = "rgba(255, 209, 102, 0.35)";
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    // guardians
    for (const guardian of engine.guardians) {
      if (guardian.condition === "respawn") {
        const center = toPixel(guardian.home.x, guardian.home.y);
        ctx.beginPath();
        ctx.setLineDash([3, 4]);
        ctx.arc(center.x, center.y, cell * 0.26, 0, Math.PI * 2);
        ctx.strokeStyle = "rgba(255,255,255,0.35)";
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.setLineDash([]);
        continue;
      }
      const center = visualPosition(guardian);
      const config = GUARDIAN_CONFIG[guardian.id];
      const radius = cell * 0.32;
      ctx.save();
      if (guardian.condition === "phase") {
        ctx.globalAlpha = 0.32;
      }
      let fill = config.color;
      if (guardian.condition === "petrify") fill = "#8d8d8d";
      else if (guardian.condition === "chaos") fill = "#b388ff";
      if (guardian.condition === "trap") {
        ctx.beginPath();
        ctx.arc(center.x, center.y, radius + 3, 0, Math.PI * 2);
        ctx.strokeStyle = "#ff9f43";
        ctx.lineWidth = 2;
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.arc(center.x, center.y, radius, 0, Math.PI * 2);
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.strokeStyle = "rgba(0,0,0,0.55)";
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.fillStyle = "#1b140d";
      ctx.font = `700 ${Math.max(9, cell * 0.3)}px system-ui, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(t(config.shortKey), center.x, center.y + 0.5);

      if (guardian.condition === "normal" && (guardian.behavior === "alert" || guardian.behavior === "hunt")) {
        ctx.fillStyle = guardian.behavior === "alert" ? "#ffe08a" : "#ff6b6b";
        ctx.font = `700 ${Math.max(11, cell * 0.42)}px system-ui, sans-serif`;
        ctx.fillText(guardian.behavior === "alert" ? "?" : "!", center.x, center.y - radius - cell * 0.26);
      }
      ctx.restore();
    }

    // player
    const playerCenter = visualPosition(engine.player);
    ctx.beginPath();
    ctx.arc(playerCenter.x, playerCenter.y, cell * 0.32, 0, Math.PI * 2);
    ctx.fillStyle = "#ffd166";
    ctx.fill();
    ctx.strokeStyle = "#24180a";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(playerCenter.x, playerCenter.y, cell * 0.16, 0, Math.PI * 2);
    ctx.fillStyle = "#24180a";
    ctx.fill();

    // player facing marker
    const facingDelta = DIRECTION_DELTA[engine.player.lastDir];
    ctx.beginPath();
    ctx.moveTo(playerCenter.x + facingDelta.x * cell * 0.4, playerCenter.y + facingDelta.y * cell * 0.4);
    ctx.lineTo(
      playerCenter.x + facingDelta.x * cell * 0.24 - facingDelta.y * cell * 0.1,
      playerCenter.y + facingDelta.y * cell * 0.24 + facingDelta.x * cell * 0.1,
    );
    ctx.lineTo(
      playerCenter.x + facingDelta.x * cell * 0.24 + facingDelta.y * cell * 0.1,
      playerCenter.y + facingDelta.y * cell * 0.24 - facingDelta.x * cell * 0.1,
    );
    ctx.closePath();
    ctx.fillStyle = "#ffe9a8";
    ctx.fill();
  }
}
