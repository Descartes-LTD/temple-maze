/**
 * PixiJS in-game HUD.
 *
 * During the migration this renderer mirrors the state that TempleApp still
 * writes to its hidden DOM nodes, while every visible pixel (stats, objective,
 * minimap, items, hammer, D-pad, countdown, toast and pause/result menu) is
 * drawn by Pixi. Pointer input is routed straight back into the game.
 */
import { Application, Container, Graphics, Rectangle, Sprite, Text, Texture } from "pixi.js";
import {
  PALETTE,
  ScrollView,
  button,
  imageTexture,
  panel,
  sprite,
  svgTexture,
  text,
  type UIButton,
} from "./kit";
import { icon } from "../ui";
import { relicArt } from "../procedural/relics";
import { styles } from "../procedural/themes";
import { GRADE_KEYS, ITEM_NAME_KEYS, ITEM_TYPES } from "../../core/config";
import type { Direction } from "../../core/types";
import { t } from "../../i18n";

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T | null;
const ICONS = ["guard", "coin", "gem", "doll", "hammer", "pause", "move", "speed", "phase", "petrify", "trap", "lightFoot", "smoke", "key", "relic", ...ITEM_TYPES];
const RELIC_WORLDS = ["qin", "inca", "egypt", "angkor", "atlantis", "training"];
const GRADE_COLORS = [0xc79664, 0xeae6c8, 0x6dbfff, 0xb48bff, 0xffbd32];
const DIRS: Direction[] = ["up", "left", "down", "right"];
const DIR_KEYS: Record<Direction, string> = { up: "W", left: "A", down: "S", right: "D" };
const DIRS_ICON_ROT: Record<Direction, number> = { up: 0, left: -Math.PI / 2, down: Math.PI, right: Math.PI / 2 };

export type HudActions = {
  hold: (id: string, dir: Direction) => void;
  release: (id: string) => void;
  cast: (slot: number) => void;
  drop: (slot: number) => void;
};

type Rect = { x: number; y: number; w: number; h: number };

export class PixiGameUI {
  private app?: Application;
  private canvas?: HTMLCanvasElement;
  private root = new Container();
  private icons = new Map<string, Texture>();
  private relics = new Map<string, Texture>();
  private rect: Rect = { x: 0, y: 0, w: 0, h: 0 };
  private markersSprite?: Sprite;
  private markersTex?: Texture;
  private mapSprite?: Sprite;
  private mapTex?: Texture;
  private markersCanvas?: HTMLCanvasElement;
  private mapCanvas?: HTMLCanvasElement;
  private temple?: HTMLElement;
  private training = false;
  private expanded = false;
  private theme = "";
  private layoutKey = "";
  private ready = false;

  // Static widgets (rebuilt on layout).
  private stats = new Container();
  private statsBg = new Graphics();
  private scoreLabel?: Text;
  private scoreText?: Text;
  private coinIcon?: Sprite;
  private coinText?: Text;
  private gemIcon?: Sprite;
  private gemText?: Text;
  private relicBg = new Graphics();
  private relicSprite?: Sprite;
  private lives: Sprite[] = [];
  private header = new Container();
  private headerBg = new Graphics();
  private placeText?: Text;
  private objectiveText?: Text;
  private pauseBtn = new Container();
  private pauseBg = new Graphics();
  private pauseIcon?: Sprite;
  private mapPanel = new Container();
  private mapBg = new Graphics();
  private mapNorth?: Text;
  private mapLegend?: Text;
  private pad = new Container();
  private padButtons = new Map<Direction, { root: Container; bg: Graphics; icon: Sprite; key: Text }>();
  private padPressed = new Map<Direction, boolean>();
  private footer = new Container();
  private modeText?: Text;
  private clockText?: Text;
  private seedText?: Text;
  private effectsText?: Text;
  private gear = new Container();
  private slotWidgets: {
    root: Container;
    bg: Graphics;
    icon: Sprite;
    key: Text;
    label: Text;
    count: Text;
    grade: Text;
    disabled: boolean;
  }[] = [];
  private hammer = new Container();
  private hammerBg = new Graphics();
  private hammerIcon?: Sprite;
  private hammerKey?: Text;
  private hammerCd?: Text;
  private hammerDisabled = false;
  private hammerReady = false;
  private toast = new Container();
  private toastBg = new Graphics();
  private toastText?: Text;
  private toastSignature = "";
  private countdown = new Container();
  private cdBg = new Graphics();
  private cdArc = new Graphics();
  private cdDigit?: Text;
  private cdKey = "";
  private menu: Container = new Container();
  private menuSignature = "";
  private lessonPanel: Container = new Container();
  private lessonSig = "";
  private trainingMenu: Container = new Container();
  private trainingMenuSig = "";
  private toastHeight = 0;
  private toastWidth = 0;

  constructor(private actions: HudActions) {}

  async init() {
    await document.fonts.load("700 28px TempleSerif").catch(() => {});
    await this.ensureIcons();
    for (const w of RELIC_WORLDS) {
      if (!this.relics.has(w)) this.relics.set(w, await svgTexture(relicArt(w as never), { width: 128 }));
    }
    const app = new Application();
    await app.init({
      width: window.innerWidth,
      height: window.innerHeight,
      backgroundAlpha: 0,
      antialias: true,
      autoDensity: true,
      resolution: Math.min(window.devicePixelRatio || 1, 2),
      resizeTo: window,
    });
    this.app = app;
    this.canvas = app.canvas as HTMLCanvasElement;
    Object.assign(this.canvas.style, {
      position: "fixed",
      inset: "0",
      width: "100%",
      height: "100%",
      zIndex: "8",
      touchAction: "none",
    });
    this.canvas.id = "pixi-hud";
    document.body.appendChild(this.canvas);
    app.stage.addChild(this.root);
    this.buildWidgets();
    this.bindDom();
    app.ticker.add(() => this.sync());
    app.ticker.start();
    this.ready = true;
  }

  /** Re-bind after TempleApp rebuilds its DOM (language switch etc.). */
  bindDom() {
    this.temple = $("temple") ?? undefined;
    const temple = this.temple;
    if (!temple) return;
    temple.classList.add("pixi-ui");
    if ($("fresh")) temple.classList.add("pixi-campaign");
    this.markersCanvas = $<HTMLCanvasElement>("markers") ?? undefined;
    this.mapCanvas = $<HTMLCanvasElement>("map") ?? undefined;
    this.markersTex?.destroy(true);
    this.mapTex?.destroy(true);
    this.markersSprite?.destroy();
    this.mapSprite?.destroy();
    this.markersSprite = undefined;
    this.mapSprite = undefined;
    if (this.markersCanvas) {
      this.markersTex = Texture.from(this.markersCanvas);
      this.markersSprite = new Sprite(this.markersTex);
      this.root.addChildAt(this.markersSprite, 0);
    }
    if (this.mapCanvas) {
      this.mapTex = Texture.from(this.mapCanvas);
      this.mapSprite = new Sprite(this.mapTex);
      this.mapPanel.addChildAt(this.mapSprite, 1);
    }
    this.layoutKey = "";
    this.menuSignature = "";
    this.lessonSig = "";
    this.trainingMenuSig = "";
    this.layout();
  }

  private async ensureIcons() {
    for (const name of ICONS) {
      if (!this.icons.has(name)) this.icons.set(name, await svgTexture(icon(name), { width: 64, color: 0xffffff }));
    }
  }

  private get W() {
    return this.rect.w;
  }
  private get H() {
    return this.rect.h;
  }
  private click(id: string) {
    $(id)?.click();
  }

  /* ------------------------- widget construction ------------------------- */

  private buildWidgets() {
    this.root.addChild(
      this.stats,
      this.header,
      this.pauseBtn,
      this.mapPanel,
      this.pad,
      this.footer,
      this.effects,
      this.gear,
      this.toast,
      this.countdown,
      this.lessonPanel,
      this.menu,
      this.trainingMenu,
    );
    this.buildStats();
    this.buildHeader();
    this.buildPause();
    this.buildMap();
    this.buildPad();
    this.buildFooter();
    this.buildGear();
    this.buildToast();
    this.buildCountdown();
  }

  private effects: Text = text("", { size: 13, color: PALETTE.aqua, align: "center" });

  private buildStats() {
    this.stats.addChild(this.statsBg);
    this.scoreLabel = text(t("debug.score"), { size: 11, color: PALETTE.textDim, bold: true });
    this.scoreText = text("00000", { size: 23, title: true, color: PALETTE.gold, bold: true });
    this.coinIcon = sprite(this.icons.get("coin")!, 16, 16);
    this.coinIcon.tint = PALETTE.gold;
    this.coinText = text("", { size: 13, color: PALETTE.cream });
    this.gemIcon = sprite(this.icons.get("gem")!, 16, 16);
    this.gemIcon.tint = PALETTE.aqua;
    this.gemText = text("", { size: 13, color: PALETTE.aqua });
    this.stats.addChild(this.scoreLabel, this.scoreText, this.coinIcon, this.coinText, this.gemIcon, this.gemText, this.relicBg);
    for (let i = 0; i < 2; i++) {
      const s = sprite(this.icons.get("doll")!, 24, 24);
      s.tint = PALETTE.gold;
      this.lives.push(s);
      this.stats.addChild(s);
    }
    this.relicSprite = new Sprite(Texture.EMPTY);
    this.relicSprite.visible = false;
    this.stats.addChild(this.relicSprite);
  }

  private buildHeader() {
    this.header.addChild(this.headerBg);
    this.placeText = text("", { size: 20, title: true, color: PALETTE.goldBright, bold: true, align: "center" });
    this.objectiveText = text("", { size: 12, color: PALETTE.cream, align: "center" });
    this.header.addChild(this.placeText, this.objectiveText);
  }

  private buildPause() {
    this.pauseBtn.addChild(this.pauseBg);
    this.pauseIcon = sprite(this.icons.get("pause")!, 20, 20);
    this.pauseIcon.tint = PALETTE.gold;
    this.pauseBtn.addChild(this.pauseIcon);
    this.pauseBtn.eventMode = "static";
    this.pauseBtn.cursor = "pointer";
    this.pauseBtn.on("pointertap", () => this.click("pause"));
  }

  private buildMap() {
    this.mapPanel.addChild(this.mapBg);
    this.mapBg.eventMode = "static";
    this.mapBg.cursor = "pointer";
    this.mapBg.on("pointertap", () => this.click("atlas"));
    this.mapSprite = new Sprite(Texture.EMPTY);
    this.mapPanel.addChild(this.mapSprite);
    this.mapNorth = text("N", { size: 11, title: true, color: PALETTE.cream, bold: true });
    this.mapLegend = text("", { size: 11, color: PALETTE.text, align: "center" });
    this.mapLegend.visible = false;
    this.mapPanel.addChild(this.mapNorth, this.mapLegend);
  }

  private buildPad() {
    this.pad.eventMode = "static";
    this.pad.hitArea = new Rectangle(0, 0, 160, 110);
    for (const dir of DIRS) {
      const root = new Container();
      const bg = new Graphics();
      const iconSprite = sprite(this.icons.get("move")!, 18, 18);
      iconSprite.tint = PALETTE.gold;
      iconSprite.rotation = DIRS_ICON_ROT[dir];
      const key = text(DIR_KEYS[dir], { size: 11, color: PALETTE.goldBright, bold: true });
      root.addChild(bg, iconSprite, key);
      root.eventMode = "static";
      root.cursor = "pointer";
      root.on("pointerdown", (e) => {
        const id = "touch" + e.pointerId;
        this.actions.hold(id, dir);
        (root as unknown as { _pointer?: number })._pointer = e.pointerId;
      });
      root.on("pointerover", (e) => {
        const active = (root as unknown as { _pointer?: number })._pointer;
        if (active === undefined || active !== e.pointerId) return;
        this.actions.hold("touch" + e.pointerId, dir);
      });
      const end = (e: { pointerId: number }) => {
        const active = (root as unknown as { _pointer?: number })._pointer;
        if (active !== e.pointerId) return;
        (root as unknown as { _pointer?: number })._pointer = undefined;
        this.actions.release("touch" + e.pointerId);
      };
      root.on("pointerup", end);
      root.on("pointerupoutside", end);
      root.on("pointercancel", end);
      this.pad.addChild(root);
      this.padButtons.set(dir, { root, bg, icon: iconSprite, key });
    }
    this.app?.stage.on("pointerup", (e) => {
      for (const [, b] of this.padButtons) (b.root as unknown as { _pointer?: number })._pointer = undefined;
      if (e.pointerId !== undefined) this.actions.release("touch" + e.pointerId);
    });
  }

  private buildFooter() {
    this.modeText = text("", { size: 12, color: PALETTE.goldBright, bold: true });
    this.clockText = text("", { size: 12, color: PALETTE.text });
    this.seedText = text("", { size: 12, color: PALETTE.text });
    this.footer.addChild(this.modeText, this.clockText, this.seedText);
  }

  private buildGear() {
    for (let i = 0; i < 5; i++) {
      const root = new Container();
      const bg = new Graphics();
      const iconSprite = new Sprite(Texture.EMPTY);
      const key = text(String(i + 1), { size: 10, color: PALETTE.textDim, bold: true });
      const label = text("", { size: 9, color: PALETTE.text });
      const count = text("", { size: 11, color: PALETTE.gold, bold: true });
      const grade = text("", { size: 10, color: PALETTE.goldBright });
      root.addChild(bg, iconSprite, key, label, count, grade);
      root.eventMode = "static";
      root.cursor = "pointer";
      let timer = 0;
      let dropped = false;
      root.on("pointerdown", () => {
        window.clearTimeout(timer);
        dropped = false;
        const w = this.slotWidgets[i];
        if (!w || w.disabled) return;
        timer = window.setTimeout(() => {
          dropped = true;
          this.actions.drop(i);
        }, 600);
      });
      root.on("pointerup", () => {
        window.clearTimeout(timer);
        if (!dropped) this.actions.cast(i);
        dropped = false;
      });
      root.on("pointerupoutside", () => window.clearTimeout(timer));
      root.on("pointercancel", () => window.clearTimeout(timer));
      root.on("pointerleave", () => window.clearTimeout(timer));
      this.gear.addChild(root);
      this.slotWidgets.push({ root, bg, icon: iconSprite, key, label, count, grade, disabled: true });
    }
    this.hammer.addChild(this.hammerBg);
    this.hammerIcon = sprite(this.icons.get("hammer")!, 26, 26);
    this.hammerIcon.tint = PALETTE.gold;
    this.hammerKey = text("E", { size: 11, color: PALETTE.goldBright, bold: true });
    this.hammerCd = text("", { size: 11, color: PALETTE.cream, bold: true });
    this.hammer.addChild(this.hammerIcon, this.hammerKey, this.hammerCd);
    this.hammer.eventMode = "static";
    this.hammer.cursor = "pointer";
    this.hammer.on("pointertap", () => this.click("mallet"));
    this.gear.addChild(this.hammer);
  }

  private buildToast() {
    this.toast.addChild(this.toastBg);
    this.toastText = text("", { size: 15, color: PALETTE.cream, align: "center" });
    this.toast.addChild(this.toastText);
    this.toast.visible = false;
  }

  private buildCountdown() {
    this.countdown.addChild(this.cdBg, this.cdArc);
    this.cdDigit = text("", { size: 56, title: true, color: PALETTE.goldBright, bold: true, align: "center" });
    this.countdown.addChild(this.cdDigit);
    this.countdown.visible = false;
  }

  /* ------------------------------ layout ------------------------------ */

  private layout() {
    const temple = this.temple;
    if (!temple || !this.app || !this.markersSprite) return;
    const r = temple.getBoundingClientRect();
    this.rect = { x: r.left, y: r.top, w: r.width, h: r.height };
    this.training = temple.classList.contains("training");
    this.expanded = $("atlas")?.getAttribute("aria-expanded") === "true";
    this.theme = temple.dataset.theme ?? "";
    const W = this.W,
      H = this.H;
    const edge = Math.max(12, Math.min(34, W * 0.02));
    const left = edge,
      right = edge,
      top = edge,
      bottom = edge;
    const small = W < 700;
    const short = H < 460;

    // Full-screen markers layer.
    this.markersSprite.position.set(r.left, r.top);
    this.markersSprite.width = W;
    this.markersSprite.height = H;

    // Stats panel (hidden during training: the DOM lesson panel replaces it).
    this.stats.visible = !this.training;
    const statsW = small ? 238 : 286;
    const statsH = small ? 68 : 76;
    this.stats.x = r.left + left;
    this.stats.y = r.top + top;
    const sb = this.statsBg;
    sb.clear();
    sb.roundRect(0, 0, statsW, statsH, 8).fill({ color: 0x07161d, alpha: 0.86 }).stroke({ color: PALETTE.gold, width: 1, alpha: 0.55 });
    this.scoreLabel!.x = 12;
    this.scoreLabel!.y = 7;
    this.scoreText!.x = 12;
    this.scoreText!.y = 19;
    this.scoreText!.style.fontSize = small ? 20 : 23;
    const statsMidY = small ? 48 : 56;
    this.coinIcon!.position.set(12, statsMidY);
    this.coinText!.x = 32;
    this.coinText!.y = statsMidY - 2;
    this.gemIcon!.position.set(small ? 92 : 110, statsMidY);
    this.gemText!.x = small ? 112 : 130;
    this.gemText!.y = statsMidY - 2;
    const relicSize = small ? 34 : 44;
    const relicX = statsW - relicSize - 12;
    this.relicBg.clear();
    this.relicBg.roundRect(relicX, (statsH - relicSize) / 2, relicSize, relicSize, 6).fill({ color: 0x0b222a, alpha: 0.9 }).stroke({ color: 0xc99d5e, width: 1, alpha: 0.8 });
    if (this.relicSprite) {
      this.relicSprite.width = relicSize - 8;
      this.relicSprite.height = relicSize - 8;
      this.relicSprite.x = relicX + 4;
      this.relicSprite.y = (statsH - relicSize + 8) / 2;
    }
    this.lives.forEach((s, i) => {
      const lw = small ? 20 : 24;
      s.width = s.height = lw;
      s.x = relicX - 8 - lw - (1 - i) * (lw + 4);
      s.y = statsH - (small ? 26 : 31);
    });

    // Objective header.
    this.header.visible = !this.training;
    const headerW = Math.min(small ? W - left - right - 12 : 430, W * (small ? 0.7 : 0.42));
    const headerH = small ? 48 : 58;
    this.header.x = r.left + (W - headerW) / 2;
    this.header.y = r.top + (small ? top + statsH + 8 : top);
    const hb = this.headerBg;
    hb.clear();
    const palette = styles?.[this.theme as keyof typeof styles];
    const banner = palette ? parseInt(palette.ink.slice(1), 16) : 0x10262e;
    hb.roundRect(0, 0, headerW, headerH, 6).fill({ color: banner, alpha: 0.94 }).stroke({ color: PALETTE.gold, width: 1, alpha: 0.55 });
    hb.poly([headerW / 2 - 10, 0, headerW / 2, 8, headerW / 2 + 10, 0]).fill({ color: PALETTE.gold, alpha: 0.85 });
    if (this.placeText) {
      this.placeText.style.fontSize = small ? 16 : 20;
      this.placeText.style.wordWrap = true;
      this.placeText.style.wordWrapWidth = headerW - 24;
      this.placeText.x = 12;
      this.placeText.y = 8;
      this.placeText.anchor.set(0, 0);
    }
    if (this.objectiveText) {
      this.objectiveText.style.wordWrap = true;
      this.objectiveText.style.wordWrapWidth = headerW - 24;
      this.objectiveText.x = 12;
      this.objectiveText.y = small ? 29 : 35;
      this.objectiveText.anchor.set(0, 0);
    }

    // Pause button.
    const pauseSize = small ? 38 : 44;
    this.pauseBtn.x = r.left + W - right - pauseSize;
    this.pauseBtn.y = r.top + top;
    this.pauseBtn.hitArea = new Rectangle(0, 0, pauseSize, pauseSize);
    this.pauseBg.clear();
    this.pauseBg.roundRect(0, 0, pauseSize, pauseSize, 7).fill({ color: 0x07161d, alpha: 0.86 }).stroke({ color: PALETTE.gold, width: 1, alpha: 0.55 });
    if (this.pauseIcon) {
      this.pauseIcon.width = this.pauseIcon.height = small ? 17 : 20;
      this.pauseIcon.x = (pauseSize - this.pauseIcon.width) / 2;
      this.pauseIcon.y = (pauseSize - this.pauseIcon.height) / 2;
    }

    // Minimap panel.
    const mapSize = this.expanded ? (small ? 150 : 215) : small ? 104 : 138;
    const legendH = this.expanded ? 34 : 0;
    const mapX = r.left + W - right - pauseSize - 10 - mapSize;
    this.mapPanel.x = mapX;
    this.mapPanel.y = r.top + top;
    this.mapBg.clear();
    this.mapBg.roundRect(0, 0, mapSize, mapSize + legendH, 8).fill({ color: 0x07161d, alpha: 0.84 }).stroke({ color: PALETTE.gold, width: 1, alpha: 0.5 });
    this.mapBg.hitArea = new Rectangle(0, 0, mapSize, mapSize + legendH);
    this.mapBg.eventMode = "static";
    this.mapBg.cursor = "pointer";
    if (this.mapSprite) {
      this.mapSprite.x = 7;
      this.mapSprite.y = 7;
      this.mapSprite.width = mapSize - 14;
      this.mapSprite.height = mapSize - 14;
    }
    if (this.mapNorth) {
      this.mapNorth.x = mapSize / 2 - this.mapNorth.width / 2;
      this.mapNorth.y = 7;
    }
    if (this.mapLegend) {
      this.mapLegend.visible = this.expanded;
      this.mapLegend.style.wordWrap = true;
      this.mapLegend.style.wordWrapWidth = mapSize - 12;
      this.mapLegend.x = 6;
      this.mapLegend.y = mapSize;
    }

    // Touch D-pad.
    const padSize = small ? 32 : short ? 36 : 44;
    const padGap = small ? 4 : 6;
    this.pad.x = r.left + left;
    this.pad.y = r.top + H - bottom - padSize * 2 - padGap;
    this.pad.hitArea = new Rectangle(0, 0, padSize * 3 + padGap * 2, padSize * 2 + padGap);
    const pos: Record<Direction, [number, number]> = {
      up: [1, 0],
      left: [0, 1],
      down: [1, 1],
      right: [2, 1],
    };
    for (const dir of DIRS) {
      const b = this.padButtons.get(dir)!;
      const [cx, cy] = pos[dir];
      b.root.x = cx * (padSize + padGap);
      b.root.y = cy * (padSize + padGap);
      b.root.hitArea = new Rectangle(0, 0, padSize, padSize);
      b.bg.clear();
      b.bg.roundRect(0, 0, padSize, padSize, 6).fill({ color: 0x07161d, alpha: 0.82 }).stroke({ color: PALETTE.gold, width: 1, alpha: 0.5 });
      b.icon.width = b.icon.height = Math.min(18, padSize * 0.42);
      b.icon.x = padSize / 2 - b.icon.width / 2;
      b.icon.y = padSize / 2 - b.icon.height / 2 - 1;
      b.key.x = padSize - 12;
      b.key.y = padSize - 16;
      this.padPressed.set(dir, false);
    }

    // Item slots + hammer.
    const slot = small ? 34 : 48;
    const gap = small ? 3 : 6;
    const hammerSize = small ? 46 : 62;
    const gearW = slot * 5 + gap * 4 + (small ? 8 : 10) + hammerSize;
    this.gear.x = r.left + W - right - gearW;
    this.gear.y = r.top + H - bottom - Math.max(slot, hammerSize);
    this.slotWidgets.forEach((w, i) => {
      w.root.visible = true;
      w.root.x = i * (slot + gap);
      w.root.y = 0;
      w.root.hitArea = new Rectangle(0, 0, slot, slot);
      w.bg.clear();
      w.bg.roundRect(0, 0, slot, slot, 6).fill({ color: 0x07161d, alpha: 0.82 }).stroke({ color: 0x9fbcb6, width: 1, alpha: 0.45 });
      w.key.x = 4;
      w.key.y = 3;
      w.icon.width = w.icon.height = slot * 0.46;
      w.icon.x = slot / 2 - w.icon.width / 2;
      w.icon.y = slot / 2 - w.icon.height / 2 - 3;
      w.label.x = 4;
      w.label.y = slot - 14;
      w.label.visible = !small;
      w.count.x = slot - 14;
      w.count.y = 2;
      w.grade.x = slot - 13;
      w.grade.y = slot - 14;
    });
    this.hammer.x = slot * 5 + gap * 4 + (small ? 8 : 10);
    this.hammer.y = (slot - hammerSize) / 2;
    this.hammer.hitArea = new Rectangle(0, 0, hammerSize, hammerSize);
    this.hammerBg.clear();
    this.hammerBg.circle(hammerSize / 2, hammerSize / 2, hammerSize / 2 - 2).fill({ color: 0x07161d, alpha: 0.9 }).stroke({ color: 0xc99d5e, width: 2, alpha: 0.8 });
    if (this.hammerIcon) {
      this.hammerIcon.width = this.hammerIcon.height = hammerSize * 0.42;
      this.hammerIcon.x = hammerSize / 2 - this.hammerIcon.width / 2;
      this.hammerIcon.y = hammerSize / 2 - this.hammerIcon.height / 2 - 2;
    }
    if (this.hammerKey) {
      this.hammerKey.x = hammerSize / 2 - this.hammerKey.width / 2;
      this.hammerKey.y = hammerSize - 16;
    }
    if (this.hammerCd) {
      this.hammerCd.x = hammerSize / 2 - this.hammerCd.width / 2;
      this.hammerCd.y = 2;
    }

    // Footer / effects.
    this.footer.visible = !this.training && W >= 700;
    const footerY = r.top + H - bottom - 20;
    this.footer.y = footerY;
    const center = r.left + W / 2;
    if (this.modeText && this.clockText && this.seedText) {
      this.modeText.x = center - 150;
      this.clockText.x = center - 30;
      this.seedText.x = center + 50;
    }
    if (this.effects) {
      this.effects.visible = !this.training && this.effects.text !== "";
      this.effects.style.wordWrap = true;
      this.effects.style.wordWrapWidth = Math.min(560, W - 300);
      this.effects.x = center - this.effects.width / 2;
      this.effects.y = r.top + top + 66;
    }

    // Countdown centered in the game rect.
    this.countdown.x = r.left + W / 2;
    this.countdown.y = r.top + H / 2;
    const cdSize = Math.max(92, Math.min(196, Math.min(W, H) * 0.24));
    this.cdBg.clear();
    this.cdBg.circle(0, 0, cdSize * 0.42).fill({ color: 0x061017, alpha: 0.95 }).stroke({ color: PALETTE.gold, width: 1, alpha: 0.35 });
    if (this.cdDigit) {
      this.cdDigit.style.fontSize = Math.round(cdSize * 0.32);
      this.cdDigit.anchor.set(0.5);
      this.cdDigit.x = 0;
      this.cdDigit.y = 0;
    }
    this.menuSignature = "";
    this.layoutKey = `${Math.round(W)}x${Math.round(H)}-${this.training}-${this.expanded}-${this.theme}`;
  }

  /* ------------------------------- sync ------------------------------- */

  private set(node: Text | undefined, value: string) {
    if (node && node.text !== value) node.text = value;
  }

  private sync() {
    if (!this.ready || !this.app) return;
    this.app.resize();
    const temple = $("temple");
    if (!temple) return;
    if (temple !== this.temple) this.bindDom();
    const r = temple.getBoundingClientRect();
    const ariaExpanded = $("atlas")?.getAttribute("aria-expanded") === "true";
    const key = `${Math.round(r.width)}x${Math.round(r.height)}-${temple.classList.contains("training")}-${ariaExpanded}-${temple.dataset.theme ?? ""}`;
    if (key !== this.layoutKey) this.layout();
    if (this.markersTex) this.markersTex.source.update();
    if (this.mapTex) this.mapTex.source.update();

    const training = this.training;
    const score = $("score")?.textContent ?? "";
    const coins = $("coins")?.textContent ?? "";
    const gems = $("gems")?.textContent ?? "";
    this.set(this.scoreText, score);
    this.set(this.coinText, coins);
    this.set(this.gemText, gems);
    const relicWorld = $("relic-slot")?.dataset.item ?? "";
    if (this.relicSprite) {
      const tex = relicWorld ? this.relics.get(relicWorld) : undefined;
      this.relicSprite.visible = !!tex;
      if (tex && this.relicSprite.texture !== tex) this.relicSprite.texture = tex;
    }
    const spent = temple.querySelectorAll(".life svg.spent").length;
    this.lives.forEach((s, i) => {
      s.alpha = spent > 0 && i >= 2 - spent ? 0.25 : 1;
    });

    const place = $("place")?.textContent ?? "";
    const objective = $("objective")?.textContent ?? "";
    this.set(this.placeText, training ? "" : place);
    this.set(this.objectiveText, training ? "" : objective);
    this.footer.visible = !training && this.W >= 700;
    this.set(this.modeText, $("mode")?.textContent ?? "");
    this.set(this.clockText, $("clock")?.textContent ?? "");
    this.set(this.seedText, $("seed")?.textContent ?? "");
    const effects = $("effects")?.textContent ?? "";
    this.set(this.effects, effects);
    this.effects.visible = !training && effects !== "";
    if (this.effects.visible) this.effects.x = this.rect.x + this.W / 2 - this.effects.width / 2;

    // D-pad pressed state comes from the game (keyboard and touch).
    for (const dir of DIRS) {
      const el = temple.querySelector<HTMLElement>(`[data-dir="${dir}"]`);
      const pressed = el?.classList.contains("pressed") ?? false;
      if (this.padPressed.get(dir) !== pressed) {
        this.padPressed.set(dir, pressed);
        const b = this.padButtons.get(dir)!;
        const s = b.root.hitArea instanceof Rectangle ? b.root.hitArea.width : 44;
        b.bg.clear();
        b.bg.roundRect(0, 0, s, s, 6).fill({ color: pressed ? 0x4f3d1d : 0x07161d, alpha: pressed ? 0.95 : 0.82 }).stroke({ color: pressed ? PALETTE.goldBright : PALETTE.gold, width: pressed ? 2 : 1, alpha: pressed ? 0.95 : 0.5 });
      }
    }

    // Slots.
    const slots = $("slots");
    this.slotsEl = slots ?? undefined;
    const slotEls = [...(this.slotsEl?.children ?? [])] as HTMLElement[];
    this.slotWidgets.forEach((w, i) => {
      const el = slotEls[i];
      if (!el) {
        w.root.visible = false;
        return;
      }
      w.root.visible = true;
      w.disabled = el.hasAttribute("disabled") || (el as HTMLButtonElement).disabled;
      const grade = Array.from(el.classList).find((c) => c.startsWith("grade"));
      const gradeNum = grade ? Number(grade.slice(5)) : 0;
      const color = GRADE_COLORS[Math.min(4, gradeNum)];
      const svgName = el.querySelector("svg")?.getAttribute("data-icon") ?? "";
      const tex = this.icons.get(svgName);
      w.icon.visible = !!tex;
      if (tex) w.icon.texture = tex;
      w.icon.tint = w.disabled ? 0x6d8583 : PALETTE.gold;
      w.count.text = el.querySelector("b")?.textContent ?? "";
      w.grade.text = el.querySelector("em")?.textContent ?? "";
      w.label.text = el.querySelector("small")?.textContent ?? "";
      w.root.alpha = w.disabled ? 0.55 : 1;
      const border = w.disabled ? 0x9fbcb6 : color;
      w.bg.clear();
      const s = w.root.hitArea instanceof Rectangle ? w.root.hitArea.width : 48;
      w.bg.roundRect(0, 0, s, s, 6).fill({ color: 0x07161d, alpha: 0.86 }).stroke({ color: border, width: w.disabled ? 1 : 1.5, alpha: w.disabled ? 0.35 : 0.9 });
    });
    // Hammer.
    const mallet = $<HTMLButtonElement>("mallet");
    const disabled = mallet?.disabled ?? false;
    const ready = mallet?.classList.contains("ready") ?? false;
    const cd = mallet?.querySelector("span")?.textContent ?? "";
    if (this.hammerDisabled !== disabled || this.hammerReady !== ready) {
      this.hammerDisabled = disabled;
      this.hammerReady = ready;
      const hs = this.hammer.hitArea instanceof Rectangle ? this.hammer.hitArea.width : 62;
      this.hammerBg.clear();
      this.hammerBg.circle(hs / 2, hs / 2, hs / 2 - 2).fill({ color: ready ? 0x4f3d1d : 0x07161d, alpha: 0.92 }).stroke({ color: ready ? PALETTE.goldBright : 0xc99d5e, width: ready ? 2.5 : 2, alpha: ready ? 1 : disabled ? 0.4 : 0.8 });
      if (this.hammerIcon) this.hammerIcon.alpha = disabled ? 0.4 : 1;
    }
    this.set(this.hammerCd, cd);

    // Map legend.
    if (this.mapLegend) {
      const legend = $("atlas")?.querySelector(".legend");
      if (legend && this.expanded) {
        const textContent = (legend.textContent ?? "").replace(/\s+/g, " ").trim();
        this.set(this.mapLegend, textContent);
        this.mapLegend.x = 6;
        this.mapLegend.y = (this.mapSprite ? this.mapSprite.y + this.mapSprite.height : 145) + 4;
      }
    }

    // Toast.
    const toastEl = $("toast");
    const toastVisible = !!toastEl && !toastEl.hidden && (toastEl.textContent ?? "") !== "";
    this.toast.visible = toastVisible;
    if (toastVisible && this.toastText) {
      const txt = toastEl!.textContent ?? "";
      if (this.toastSignature !== txt) {
        this.toastSignature = txt;
        this.toastText.text = txt;
        this.toastText.style.wordWrap = true;
        this.toastText.style.wordWrapWidth = Math.min(560, this.W - 60);
        this.toastText.anchor.set(0.5);
        const tw = this.toastText.width + 28;
        const th = this.toastText.height + 18;
        this.toastWidth = tw;
        this.toastHeight = th;
        this.toastBg.clear();
        this.toastBg.roundRect(-tw / 2, -th / 2, tw, th, 7).fill({ color: 0x07161d, alpha: 0.92 }).stroke({ color: PALETTE.gold, width: 1, alpha: 0.55 });
      }
      this.toast.x = this.rect.x + this.W / 2;
      this.toast.y = this.rect.y + this.H * 0.72;
    }

    // Countdown.
    const cdEl = $("countdown");
    const cdVisible = !!cdEl && !cdEl.hidden;
    this.countdown.visible = cdVisible;
    if (cdVisible && this.cdDigit) {
      const digit = $("ready-digit")?.textContent ?? "";
      const offsetRaw = $("ready-arc")?.style.strokeDashoffset ?? "0";
      const progress = Math.max(0, Math.min(1, 1 - Number(offsetRaw || "0")));
      const key = digit + "|" + progress.toFixed(3);
      if (key !== this.cdKey) {
        this.cdKey = key;
        this.set(this.cdDigit, digit);
        this.cdArc.clear();
        const size = Math.max(92, Math.min(196, Math.min(this.W, this.H) * 0.24));
        const radius = size * 0.36;
        this.cdArc.arc(0, 0, radius, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * progress).stroke({ color: PALETTE.goldBright, width: 5, alpha: 0.95, cap: "round" });
      }
    }

    this.syncMenu();
    this.syncTraining();
  }

  private slotsEl?: HTMLElement;

  private syncTraining() {
    const temple = this.temple;
    if (!temple) return;
    const edge = Math.max(12, Math.min(34, this.W * 0.02));
    const lesson = $("lesson");
    const menuEl = $("lesson-menu");
    const benchEl = $("bench");
    const lessonVisible = !!lesson && !lesson.hidden;
    if (!lessonVisible) {
      this.lessonPanel.visible = false;
      this.lessonSig = "";
    } else if (lesson) {
      const caption = lesson.querySelector("small")?.textContent ?? "";
      const title = lesson.querySelector("strong")?.textContent ?? "";
      const goal = lesson.querySelector("span")?.textContent ?? "";
      const detailEl = lesson.querySelector<HTMLElement>(".detail");
      const relicSlot = detailEl?.querySelector(".relic-slot");
      const relicOwned = !!relicSlot?.querySelector("svg");
      const detail = (detailEl?.textContent ?? "").replace(/\s+/g, " ").trim();
      const buttons = [...lesson.querySelectorAll<HTMLButtonElement>("button[data-action]")].map((b) => ({
        action: b.dataset.action ?? "",
        label: b.textContent ?? "",
        el: b,
      }));
      const sig = [caption, title, goal, detail, relicOwned, buttons.map((b) => b.label).join(","), this.W, this.H].join("#");
      if (sig !== this.lessonSig) {
        this.lessonSig = sig;
        this.lessonPanel.removeChildren().forEach((c) => c.destroy({ children: true }));
        this.lessonPanel.visible = true;
        const small = this.W < 700;
        const panelW = small ? this.W - edge * 2 : Math.min(348, this.W * 0.33);
        const pad = 14;
        const innerW = panelW - pad * 2;
        const content = new Container();
        let y = pad;
        const capT = text(caption, { size: 11, color: PALETTE.textDim, width: innerW });
        capT.x = pad;
        capT.y = y;
        content.addChild(capT);
        y += capT.height + 2;
        const titleT = text(title, { size: 18, title: true, color: PALETTE.goldBright, bold: true, width: innerW });
        titleT.x = pad;
        titleT.y = y;
        content.addChild(titleT);
        y += titleT.height + 4;
        const goalT = text(goal, { size: 13, color: PALETTE.cream, width: innerW });
        goalT.x = pad;
        goalT.y = y;
        content.addChild(goalT);
        y += goalT.height + 6;
        if (relicSlot) {
          const rs = 44;
          const box = new Graphics();
          box.roundRect(pad, y, rs, rs, 6).fill({ color: 0x0b222a, alpha: 0.9 }).stroke({ color: 0xc99d5e, width: 1, alpha: 0.8 });
          content.addChild(box);
          if (relicOwned) {
            const tex = this.relics.get("training");
            if (tex) {
              const s = new Sprite(tex);
              s.width = s.height = rs - 8;
              s.x = pad + 4;
              s.y = y + 4;
              content.addChild(s);
            }
          }
          y += rs + 6;
        } else if (detail) {
          const detailT = text(detail, { size: 13, color: PALETTE.aqua, width: innerW, bold: true });
          detailT.x = pad;
          detailT.y = y;
          content.addChild(detailT);
          y += detailT.height + 6;
        }
        let bx = pad;
        const btnW = buttons.length > 1 ? Math.max(96, (innerW - (buttons.length - 1) * 8) / buttons.length) : innerW;
        for (const b of buttons) {
          const btn = button(b.label, { style: "secondary", width: btnW, height: 34, size: 13 }, () => b.el.click());
          btn.x = bx;
          btn.y = y;
          content.addChild(btn);
          bx += btnW + 8;
        }
        y += 34 + pad;
        const bg = new Graphics();
        bg.roundRect(0, 0, panelW, y, 8).fill({ color: 0x07161d, alpha: 0.9 }).stroke({ color: PALETTE.gold, width: 1.5, alpha: 0.7 });
        this.lessonPanel.addChild(bg, content);
        const mapSize = this.expanded ? (small ? 150 : 215) : small ? 104 : 138;
        this.lessonPanel.x = this.rect.x + edge;
        this.lessonPanel.y = this.rect.y + (small ? edge + mapSize + 12 : edge);
      }
    }

    const lessonMenuVisible = !!menuEl && !menuEl.hidden;
    const benchVisible = !!benchEl && !benchEl.hidden;
    if (!lessonMenuVisible && !benchVisible) {
      this.trainingMenu.visible = false;
      this.trainingMenuSig = "";
      return;
    }
    const rootEl = lessonMenuVisible ? menuEl! : benchEl!;
    const pane = rootEl.querySelector<HTMLElement>(".pane, .sheet") ?? rootEl;
    const caption = pane.querySelector("small")?.textContent ?? "";
    const title = pane.querySelector("h2")?.textContent ?? "";
    const steps = [...pane.querySelectorAll<HTMLElement>(".steps span")].map((s) => ({
      text: s.textContent ?? "",
      checked: s.classList.contains("checked"),
    }));
    const lines = [...pane.querySelectorAll<HTMLElement>("p")].map((p) => p.textContent ?? "");
    const limits = [...pane.querySelectorAll<HTMLElement>(".limits > div")].map((d) => d.textContent ?? "");
    const items = [...pane.querySelectorAll<HTMLElement>(".bench-items")].map((d) => d.textContent ?? "");
    const buttons = [...pane.querySelectorAll<HTMLButtonElement>("button[data-action]")].map((b) => ({
      label: b.textContent ?? "",
      el: b,
    }));
    const sig = [
      lessonMenuVisible ? "menu" : "bench",
      caption,
      title,
      steps.map((s) => s.text + s.checked).join("|"),
      lines.join("|"),
      limits.join("|"),
      items.join("|"),
      buttons.map((b) => b.label).join("|"),
      this.W,
      this.H,
    ].join("#");
    if (sig === this.trainingMenuSig) return;
    this.trainingMenuSig = sig;
    this.trainingMenu.removeChildren().forEach((c) => c.destroy({ children: true }));
    this.trainingMenu.visible = true;
    const dim = new Graphics();
    dim.rect(this.rect.x, this.rect.y, this.W, this.H).fill({ color: 0x02090d, alpha: 0.55 });
    this.trainingMenu.addChild(dim);
    const panelW = Math.min(lessonMenuVisible ? 500 : 460, this.W - 28);
    const pad = 20;
    const innerW = panelW - pad * 2;
    const content = new Container();
    let y = pad;
    const addNode = (node: Container, gap = 8) => {
      node.x = 0;
      node.y = y;
      content.addChild(node);
      y += node.height + gap;
    };
    const holder = (child: Container, gap = 8) => {
      const h = new Container();
      h.addChild(child);
      h.height = child.height;
      addNode(h, gap);
    };
    if (caption) holder(text(caption, { size: 12, color: PALETTE.gold, bold: true, width: innerW, align: "center" }), 6);
    holder(text(title, { size: 25, title: true, color: PALETTE.cream, bold: true, width: innerW, align: "center" }), 8);
    if (steps.length) {
      const sc = new Container();
      const cols = innerW < 360 ? 1 : 2;
      const cw = (innerW - (cols - 1) * 8) / cols;
      let maxH = 0;
      steps.forEach((s, i) => {
        const chip = text(s.text, { size: 12, color: s.checked ? PALETTE.good : PALETTE.text, width: cw - 12 });
        const bg = panel(cw, chip.height + 10, { fill: s.checked ? 0x123c3d : PALETTE.panelDark, alpha: 0.8, border: s.checked ? PALETTE.good : 0x9fbcb6, radius: 5 });
        const c = new Container();
        c.addChild(bg);
        chip.x = 6;
        chip.y = 5;
        c.addChild(chip);
        c.height = chip.height + 10;
        maxH = Math.max(maxH, c.height);
        c.x = (i % cols) * (cw + 8);
        c.y = Math.floor(i / cols) * (c.height + 6);
        sc.addChild(c);
      });
      sc.height = Math.ceil(steps.length / cols) * (maxH + 6);
      holder(sc, 8);
    }
    for (const line of lines) {
      if (!line.trim()) continue;
      holder(text(line, { size: 14, color: PALETTE.text, width: innerW, align: "center" }), 6);
    }
    if (limits.length) {
      const grid = new Container();
      const cw = innerW / limits.length;
      let maxH = 0;
      limits.forEach((line, i) => {
        const tNode = text(line, { size: 12, color: PALETTE.text, width: cw - 8, align: "center" });
        const bg = panel(cw - 6, tNode.height + 12, { fill: 0x0b1d24, alpha: 0.8, border: 0x9fbcb6, radius: 5 });
        const c = new Container();
        c.addChild(bg);
        tNode.x = 4;
        tNode.y = 6;
        c.addChild(tNode);
        c.height = tNode.height + 12;
        maxH = Math.max(maxH, c.height);
        c.x = i * cw;
        c.y = 0;
        grid.addChild(c);
      });
      grid.height = maxH;
      holder(grid, 8);
    }
    for (const line of items) {
      const box = new Container();
      const tNode = text(line, { size: 13, color: PALETTE.text, width: innerW - 16 });
      const bg = panel(innerW, tNode.height + 14, { fill: 0x0b1d24, alpha: 0.8, border: 0x9fbcb6, radius: 6 });
      box.addChild(bg);
      tNode.x = 8;
      tNode.y = 7;
      box.addChild(tNode);
      box.height = tNode.height + 14;
      holder(box, 6);
    }
    const primary = buttons.shift();
    if (primary) {
      const b = button(primary.label, { style: "primary", width: innerW, height: 44, size: 16 }, () => primary.el.click());
      holder(b, 10);
    }
    const twoCol = innerW >= 320 && buttons.length > 1;
    const colW = twoCol ? (innerW - 10) / 2 : innerW;
    for (let i = 0; i < buttons.length; i += twoCol ? 2 : 1) {
      const row = new Container();
      const slice = buttons.slice(i, i + (twoCol ? 2 : 1));
      slice.forEach((b, j) => {
        const btn = button(b.label, { style: "secondary", width: colW, height: 38, size: 14 }, () => b.el.click());
        btn.x = j * (colW + 10);
        btn.y = 0;
        row.addChild(btn);
      });
      row.height = 38;
      holder(row, 8);
    }
    const panelH = y + pad - 8;
    const bg = panel(panelW, panelH, { fill: PALETTE.panelDark, alpha: 0.97, border: PALETTE.gold, radius: 10 });
    const panelRoot = new Container();
    panelRoot.addChild(bg, content);
    content.x = pad;
    content.y = 0;
    this.trainingMenu.addChild(panelRoot);
    panelRoot.x = this.rect.x + (this.W - panelW) / 2;
    panelRoot.y = this.rect.y + Math.max(10, (this.H - panelH) / 2);
  }

  private syncMenu() {
    const menuEl = $("menu");
    const campaign = !!$("fresh");
    if (!menuEl || !campaign) {
      this.menu.visible = false;
      return;
    }
    if (menuEl.hidden) {
      this.menu.visible = false;
      return;
    }
    const heading = $("heading")?.textContent ?? "";
    const summary = $("summary")?.textContent ?? "";
    const warning = $("warning")?.textContent ?? "";
    const breakdown = $("breakdown");
    const lines: string[] = [];
    if (breakdown) {
      for (const child of Array.from(breakdown.children)) {
        if (child.classList.contains("tally")) {
          for (const span of Array.from(child.children)) lines.push((span.textContent ?? "").replace(/\s+/g, " ").trim());
        } else {
          const s = (child.textContent ?? "").trim();
          if (s) lines.push(s);
        }
      }
    }
    const btnIds = ["resume", "retry", "fresh", "return", "sound"];
    const buttons = btnIds
      .map((id) => {
        const el = $<HTMLButtonElement>(id);
        if (!el || el.hidden) return "";
        return `${id}:${el.textContent ?? ""}`;
      })
      .join("|");
    const sig = [heading, summary, warning, lines.join("~"), buttons, this.W, this.H].join("#");
    if (sig === this.menuSignature) return;
    this.menuSignature = sig;
    this.menu.removeChildren().forEach((c) => c.destroy({ children: true }));
    this.menu.visible = true;
    const dim = new Graphics();
    dim.rect(this.rect.x, this.rect.y, this.W, this.H).fill({ color: 0x02090d, alpha: 0.62 });
    this.menu.addChild(dim);
    const panelW = Math.min(480, this.W - 32);
    const pad = 20;
    const innerW = panelW - pad * 2;
    const children: Container[] = [];
    let y = 0;
    const add = (child: Container, gap = 10) => {
      child.x = 0;
      child.y = y;
      this.menu.addChild(child);
      y += child.height + gap;
      return child;
    };
    const panelRoot = new Container();
    // Build content in a temporary container, then center as a whole.
    const content = new Container();
    let cy = pad;
    const addC = (node: Container, w: number, gap = 10) => {
      node.x = 0;
      node.y = cy;
      content.addChild(node);
      cy += node.height + gap;
      void w;
    };
    const cap = $("menu")?.querySelector("small")?.textContent ?? "";
    if (cap) {
      const capT = text(cap, { size: 12, color: PALETTE.textDim, width: innerW, align: "center" });
      capT.x = 0;
      capT.y = 0;
      const holder = new Container();
      holder.addChild(capT);
      holder.height = capT.height;
      addC(holder, innerW, 4);
    }
    const headingT = text(heading, { size: 26, title: true, color: PALETTE.goldBright, width: innerW, align: "center", bold: true });
    headingT.x = 0;
    headingT.y = 0;
    const hholder = new Container();
    hholder.addChild(headingT);
    hholder.height = headingT.height;
    addC(hholder, innerW, 8);
    if (summary) {
      const t1 = text(summary, { size: 15, color: PALETTE.cream, width: innerW, align: "center" });
      t1.x = 0;
      t1.y = 0;
      const holder = new Container();
      holder.addChild(t1);
      holder.height = t1.height;
      addC(holder, innerW, 8);
    }
    if (warning) {
      const t1 = text(warning, { size: 13, color: 0xffae89, width: innerW, align: "center" });
      t1.x = 0;
      t1.y = 0;
      const holder = new Container();
      holder.addChild(t1);
      holder.height = t1.height;
      addC(holder, innerW, 8);
    }
    if (lines.length) {
      const grid = new Container();
      let gy = 0;
      const half = lines.length > 4;
      const colW = half ? (innerW - 12) / 2 : innerW;
      lines.forEach((line, i) => {
        const t1 = text(line, { size: 13, color: PALETTE.text, width: colW, align: half ? "left" : "center" });
        if (half) {
          t1.x = (i % 2) * (colW + 12);
          t1.y = Math.floor(i / 2) * 22;
        } else {
          t1.x = 0;
          t1.y = gy;
          gy += t1.height + 2;
        }
        grid.addChild(t1);
      });
      grid.height = half ? Math.ceil(lines.length / 2) * 22 : gy;
      addC(grid, innerW, 10);
    }
    const makeBtn = (id: string, style: "primary" | "secondary", width: number) => {
      const el = $<HTMLButtonElement>(id);
      if (!el || el.hidden) return undefined;
      const b = button(el.textContent ?? id, { style, width, size: style === "primary" ? 17 : 14 }, () => this.click(id));
      b.x = 0;
      b.y = 0;
      return b;
    };
    const primary = makeBtn("resume", "primary", innerW);
    if (primary) {
      const holder = new Container();
      primary.x = 0;
      primary.y = 0;
      holder.addChild(primary);
      holder.height = primary.height;
      addC(holder, innerW, 10);
    }
    const secondIds = ["retry", "fresh", "return", "sound"].filter((id) => {
      const el = $<HTMLButtonElement>(id);
      return el && !el.hidden;
    });
    const twoCol = innerW >= 320 && secondIds.length > 1;
    const colW = twoCol ? (innerW - 10) / 2 : innerW;
    let row: Container | undefined;
    let rowY = 0;
    secondIds.forEach((id, i) => {
      const b = makeBtn(id, "secondary", colW);
      if (!b) return;
      if (!twoCol) {
        const holder = new Container();
        b.x = 0;
        b.y = 0;
        holder.addChild(b);
        holder.height = b.height;
        addC(holder, innerW, 8);
        return;
      }
      if (i % 2 === 0) {
        row = new Container();
        row.x = 0;
        row.y = cy;
        rowY = 0;
        content.addChild(row);
      }
      b.x = (i % 2) * (colW + 10);
      b.y = 0;
      row!.addChild(b);
      row!.height = b.height;
      rowY = b.height;
      if (i % 2 === 1 || i === secondIds.length - 1) {
        cy += rowY + 8;
      }
    });
    const panelH = cy + pad - 2;
    const panelBg = panel(panelW, panelH, { fill: PALETTE.panelDark, alpha: 0.96, border: PALETTE.gold, radius: 10 });
    panelRoot.addChild(panelBg, content);
    content.x = pad;
    content.y = 0;
    this.menu.addChild(panelRoot);
    panelRoot.x = this.rect.x + (this.W - panelW) / 2;
    panelRoot.y = this.rect.y + Math.max(12, (this.H - panelH) / 2);
    this.menu.visible = true;
  }
}
