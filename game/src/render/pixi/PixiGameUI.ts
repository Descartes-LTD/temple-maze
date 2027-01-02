/**
 * PixiJS in-game HUD.
 *
 * TempleApp passes a state snapshot through getState() and receives all
 * actions through onAction()/hold()/release(). No HUD, menu or training DOM
 * nodes are read or created by this renderer; only the #temple layout
 * container and two offscreen Canvas2D maps are referenced.
 */
import { Application, Container, Graphics, Rectangle, Sprite, Text, Texture } from "pixi.js";
import { PALETTE, button, panel, setAccessibleLabel, sprite, svgTexture, text } from "./kit";
import { icon } from "../ui";
import { relicArt } from "../procedural/relics";
import { styles } from "../procedural/themes";
import { ITEM_TYPES } from "../../core/config";
import type { Direction } from "../../core/types";
import { t } from "../../i18n";
import type { HudState } from "./hudTypes";

const ICONS = ["guard", "coin", "gem", "doll", "hammer", "pause", "move", "speed", "phase", "petrify", "trap", "lightFoot", "smoke", "key", "relic", ...ITEM_TYPES];
const RELIC_WORLDS = ["qin", "inca", "egypt", "angkor", "atlantis", "training"];
const GRADE_COLORS = [0xc79664, 0xeae6c8, 0x6dbfff, 0xb48bff, 0xffbd32];
const DIRS: Direction[] = ["up", "left", "down", "right"];
const DIR_KEYS: Record<Direction, string> = { up: "W", left: "A", down: "S", right: "D" };
const DIRS_ICON_ROT: Record<Direction, number> = { up: 0, left: -Math.PI / 2, down: Math.PI, right: Math.PI / 2 };

export type HudActions = {
  onAction: (action: string) => void;
  hold: (id: string, dir: Direction) => void;
  release: (id: string) => void;
  cast: (slot: number) => void;
  drop: (slot: number) => void;
};

type Rect = { x: number; y: number; w: number; h: number };

export class PixiGameUI {
  private state?: HudState;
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
  private lastPointerAt = 0;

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
  private confirmLayer: Container = new Container();
  private confirmSig = "";
  private lost = new Container();
  private lostBg = new Graphics();
  private lostText?: Text;
  private lostReload?: Container;
  private lostReloadLabel?: Text;
  private toastHeight = 0;
  private toastWidth = 0;

  constructor(
    private actions: HudActions,
    private getState: () => HudState,
  ) {}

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
      accessibilityOptions: {
        enabledByDefault: true,
        activateOnTab: false,
        deactivateOnMouseMove: false,
      },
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
    this.canvas.setAttribute("aria-label", t("scene.title"));
    document.body.appendChild(this.canvas);
    app.stage.addChild(this.root);
    this.buildWidgets();
    app.ticker.add(() => this.sync());
    app.ticker.start();
    this.ready = true;
  }

  /** Screen-reader layer is active only while the HUD (not the hub) owns the screen. */
  setAccessibility(enabled: boolean) {
    this.app?.renderer.accessibility?.setAccessibilityEnabled(enabled);
  }

  /** Bind only the layout container and the two offscreen Canvas2D sources. */
  bind(temple: HTMLElement, markersCanvas: HTMLCanvasElement, mapCanvas: HTMLCanvasElement) {
    this.temple = temple;
    this.markersCanvas = markersCanvas;
    this.mapCanvas = mapCanvas;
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
    this.state = this.getState();
    this.layout();
    // Development-only state hook for browser smoke tests.
    if (import.meta.env.DEV) {
      (window as unknown as Record<string, unknown>).__pixiHud = {
        state: () => this.state,
        action: (id: string) => this.actions.onAction(id),
      };
    }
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
    this.actions.onAction(id);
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
      this.confirmLayer,
      this.lost,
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
    this.buildLost();
  }

  private buildLost() {
    this.lost.addChild(this.lostBg);
    this.lostBg.eventMode = "static";
    this.lostBg.cursor = "default";
    this.lostText = text(t("scene.lost"), { size: 18, title: true, color: PALETTE.cream, width: 360, align: "center" });
    this.lost.addChild(this.lostText);
    this.lostReload = button(t("scene.reload"), { style: "primary", width: 170, height: 42, size: 16 }, () =>
      this.actions.onAction("reload"),
    );
    this.lostReloadLabel = (this.lostReload as unknown as { _label?: Text })._label;
    this.lost.addChild(this.lostReload);
    this.lost.visible = false;
  }

  private effects: Text = text("", { size: 13, color: PALETTE.aqua, align: "center" });

  private buildStats() {
    this.stats.addChild(this.statsBg);
    this.scoreLabel = text(t("hud.score"), { size: 11, color: PALETTE.textDim, bold: true });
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
    setAccessibleLabel(this.pauseBtn, t("scene.pause"));
  }

  private buildMap() {
    this.mapPanel.addChild(this.mapBg);
    this.mapBg.eventMode = "static";
    this.mapBg.cursor = "pointer";
    this.mapBg.on("pointertap", () => this.click("atlas"));
    setAccessibleLabel(this.mapBg, t("scene.map"));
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
      setAccessibleLabel(root, t("scene." + dir));
      root.on("pointerdown", (e) => {
        this.lastPointerAt = performance.now();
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
        this.lastPointerAt = performance.now();
        const active = (root as unknown as { _pointer?: number })._pointer;
        if (active !== e.pointerId) return;
        (root as unknown as { _pointer?: number })._pointer = undefined;
        this.actions.release("touch" + e.pointerId);
      };
      root.on("pointerup", end);
      root.on("pointerupoutside", end);
      root.on("pointercancel", end);
      root.on("pointertap", () => {
        // Native accessibility buttons fire pointertap without pointer events.
        if (performance.now() - this.lastPointerAt < 200) return;
        const id = "a11y-" + dir;
        this.actions.hold(id, dir);
        window.setTimeout(() => this.actions.release(id), 260);
      });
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
      root.accessiblePointerEvents = "none";
      let timer = 0;
      let dropped = false;
      root.on("pointerdown", () => {
        this.lastPointerAt = performance.now();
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
        this.lastPointerAt = performance.now();
        window.clearTimeout(timer);
        if (!dropped) this.actions.cast(i);
        dropped = false;
      });
      root.on("pointerupoutside", () => window.clearTimeout(timer));
      root.on("pointercancel", () => window.clearTimeout(timer));
      root.on("pointerleave", () => window.clearTimeout(timer));
      root.on("pointertap", () => {
        if (performance.now() - this.lastPointerAt < 200) return;
        if (this.slotWidgets[i]?.disabled) return;
        this.actions.cast(i);
      });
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
    setAccessibleLabel(this.hammer, t("scene.hammer"));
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
    this.training = this.state?.trainingMode ?? false;
    this.expanded = this.state?.mapExpanded ?? false;
    this.theme = this.state?.theme ?? "";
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

    // Stats panel (hidden during training: the Pixi lesson panel replaces it).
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
    // Graphics-lost fallback (Pixi-rendered instead of a DOM overlay).
    this.lost.x = r.left;
    this.lost.y = r.top;
    const lostW = Math.min(440, W - 32);
    const lostH = 172;
    const lx = (W - lostW) / 2;
    const ly = (H - lostH) / 2;
    this.lostBg.clear();
    this.lostBg.rect(0, 0, W, H).fill({ color: 0x02090d, alpha: 0.78 });
    this.lostBg.roundRect(lx, ly, lostW, lostH, 10).fill({ color: PALETTE.panelDark, alpha: 0.97 }).stroke({ color: PALETTE.gold, width: 1.5, alpha: 0.75 });
    if (this.lostText) {
      this.lostText.style.wordWrapWidth = lostW - 32;
      this.lostText.x = lx + 16;
      this.lostText.y = ly + 26;
    }
    if (this.lostReload) {
      this.lostReload.x = lx + (lostW - (this.lostReload.width || 170)) / 2;
      this.lostReload.y = ly + lostH - 64;
    }
    this.menuSignature = "";
    this.layoutKey = `${Math.round(W)}x${Math.round(H)}-${this.training}-${this.expanded}-${this.theme}`;
  }

  /* ------------------------------- sync ------------------------------- */

  private set(node: Text | undefined, value: string) {
    if (node && node.text !== value) node.text = value;
  }

  private sync() {
    if (!this.ready || !this.app || !this.temple) return;
    this.app.resize();
    const s = this.getState();
    this.state = s;
    const craft = s.trainingMode && s.trainingTrial === "craft";
    this.pauseBtn.visible = !craft;
    this.mapPanel.visible = !craft;
    this.pad.visible = !craft;
    this.gear.visible =
      !s.trainingMode || ["tools", "quiet", "hammer", "relic"].includes(s.trainingTrial);
    this.hammer.visible = !(s.trainingMode && (s.trainingTrial === "tools" || s.trainingTrial === "quiet"));
    setAccessibleLabel(this.pauseBtn, t("scene.pause"));
    setAccessibleLabel(this.mapBg, t("scene.map"));
    setAccessibleLabel(this.hammer, t("scene.hammer"));
    for (const dir of DIRS) setAccessibleLabel(this.padButtons.get(dir)!.root, t("scene." + dir));
    const rect = this.temple.getBoundingClientRect();
    const key = `${Math.round(rect.width)}x${Math.round(rect.height)}-${s.trainingMode}-${s.mapExpanded}-${s.theme}`;
    if (key !== this.layoutKey) this.layout();
    if (this.markersTex) this.markersTex.source.update();
    if (this.mapTex) this.mapTex.source.update();

    this.set(this.scoreText, s.score);
    this.set(this.scoreLabel, t("hud.score"));
    this.set(this.coinText, s.coins);
    this.set(this.gemText, s.gems);
    if (this.relicSprite) {
      const tex = s.relicWorld ? this.relics.get(s.relicWorld) : undefined;
      this.relicSprite.visible = !!tex;
      if (tex && this.relicSprite.texture !== tex) this.relicSprite.texture = tex;
    }
    this.lives.forEach((life, i) => {
      life.visible = i < s.totalDolls;
      life.alpha = i < s.dolls ? 1 : 0.25;
    });
    this.set(this.placeText, s.place);
    this.set(this.objectiveText, s.objective);
    this.set(this.modeText, s.mode);
    this.set(this.clockText, s.clock);
    this.set(this.seedText, s.seed);
    this.set(this.effects, s.effects);
    this.effects.visible = !s.trainingMode && s.effects !== "";
    if (this.effects.visible) this.effects.x = this.rect.x + this.W / 2 - this.effects.width / 2;

    for (const dir of DIRS) {
      const pressed = s.pressedDir === dir;
      if (this.padPressed.get(dir) !== pressed) {
        this.padPressed.set(dir, pressed);
        const b = this.padButtons.get(dir)!;
        const size = b.root.hitArea instanceof Rectangle ? b.root.hitArea.width : 44;
        b.bg.clear();
        b.bg.roundRect(0, 0, size, size, 6).fill({ color: pressed ? 0x4f3d1d : 0x07161d, alpha: pressed ? 0.95 : 0.82 }).stroke({ color: pressed ? PALETTE.goldBright : PALETTE.gold, width: pressed ? 2 : 1, alpha: pressed ? 0.95 : 0.5 });
      }
    }

    const showSlots = !(s.trainingMode && s.trainingTrial === "relic");
    this.slotWidgets.forEach((w, i) => {
      const slot = s.slots[i];
      if (!slot || slot.disabled || !showSlots) {
        w.root.visible = false;
        w.root.accessible = false;
        return;
      }
      w.root.visible = true;
      setAccessibleLabel(w.root, `${slot.grade} ${slot.label} ×${slot.count}`);
      w.disabled = slot.disabled;
      const tex = this.icons.get(slot.icon);
      w.icon.visible = !!tex;
      if (tex) w.icon.texture = tex;
      w.icon.tint = slot.disabled ? 0x6d8583 : PALETTE.gold;
      w.count.text = slot.count;
      w.grade.text = slot.grade;
      w.label.text = slot.label;
      w.root.alpha = slot.disabled ? 0.55 : 1;
      const color = GRADE_COLORS[Math.min(4, slot.gradeNum)];
      const border = slot.disabled ? 0x9fbcb6 : color;
      w.bg.clear();
      const size = w.root.hitArea instanceof Rectangle ? w.root.hitArea.width : 48;
      w.bg.roundRect(0, 0, size, size, 6).fill({ color: 0x07161d, alpha: 0.86 }).stroke({ color: border, width: slot.disabled ? 1 : 1.5, alpha: slot.disabled ? 0.35 : 0.9 });
    });

    const hammer = s.hammer;
    if (this.hammerDisabled !== hammer.disabled || this.hammerReady !== hammer.ready) {
      this.hammerDisabled = hammer.disabled;
      this.hammerReady = hammer.ready;
      const hs = this.hammer.hitArea instanceof Rectangle ? this.hammer.hitArea.width : 62;
      this.hammerBg.clear();
      this.hammerBg.circle(hs / 2, hs / 2, hs / 2 - 2).fill({ color: hammer.ready ? 0x4f3d1d : 0x07161d, alpha: 0.92 }).stroke({ color: hammer.ready ? PALETTE.goldBright : 0xc99d5e, width: hammer.ready ? 2.5 : 2, alpha: hammer.ready ? 1 : hammer.disabled ? 0.4 : 0.8 });
      if (this.hammerIcon) this.hammerIcon.alpha = hammer.disabled ? 0.4 : 1;
    }
    this.set(this.hammerCd, hammer.cooldown);

    if (this.mapLegend) {
      this.mapLegend.visible = this.expanded;
      if (this.expanded) {
        this.set(this.mapLegend, s.mapLegend);
        this.mapLegend.x = 6;
        this.mapLegend.y = (this.mapSprite ? this.mapSprite.y + this.mapSprite.height : 145) + 4;
      }
    }

    this.toast.visible = s.toast.visible && s.toast.text !== "";
    if (this.toast.visible && this.toastText) {
      const txt = s.toast.text;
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

    this.countdown.visible = s.countdown.visible;
    if (s.countdown.visible && this.cdDigit) {
      const key = s.countdown.digit + "|" + s.countdown.progress.toFixed(3);
      if (key !== this.cdKey) {
        this.cdKey = key;
        this.set(this.cdDigit, s.countdown.digit);
        this.cdArc.clear();
        const size = Math.max(92, Math.min(196, Math.min(this.W, this.H) * 0.24));
        const radius = size * 0.36;
        this.cdArc.arc(0, 0, radius, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * s.countdown.progress).stroke({ color: PALETTE.goldBright, width: 5, alpha: 0.95, cap: "round" });
      }
    }

    this.lost.visible = s.graphicsLost;
    this.set(this.lostText, t("scene.lost"));
    this.set(this.lostReloadLabel, t("scene.reload"));
    this.syncMenu();
    this.syncTraining();
    this.syncConfirm();
  }

  private syncConfirm() {
    const c = this.state?.confirm;
    if (!c) {
      this.confirmLayer.visible = false;
      this.confirmSig = "";
      return;
    }
    const sig = JSON.stringify(c) + this.W + this.H;
    if (sig === this.confirmSig) return;
    this.confirmSig = sig;
    this.confirmLayer.removeChildren().forEach((child) => child.destroy({ children: true }));
    this.confirmLayer.visible = true;
    const dim = new Graphics();
    dim.rect(this.rect.x, this.rect.y, this.W, this.H).fill({ color: 0x02090d, alpha: 0.8 });
    dim.eventMode = "static";
    dim.cursor = "default";
    this.confirmLayer.addChild(dim);
    const panelW = Math.min(460, this.W - 32);
    const pad = 20;
    const innerW = panelW - pad * 2;
    const content = new Container();
    let y = pad;
    const message = text(c.text, { size: 15, color: PALETTE.cream, width: innerW, align: "center" });
    message.x = pad;
    message.y = y;
    content.addChild(message);
    y += message.height + 16;
    const twoCol = innerW >= 290;
    const btnW = twoCol ? (innerW - 10) / 2 : innerW;
    const yes = button(c.yes, { style: "primary", width: btnW, height: 44, size: 15 }, () =>
      this.actions.onAction("confirm-yes"),
    );
    const no = button(c.no, { style: "secondary", width: btnW, height: 44, size: 15 }, () =>
      this.actions.onAction("confirm-no"),
    );
    if (twoCol) {
      yes.x = pad;
      yes.y = y;
      no.x = pad + btnW + 10;
      no.y = y;
      content.addChild(yes, no);
      y += 44;
    } else {
      yes.x = pad;
      yes.y = y;
      no.x = pad;
      no.y = y + 44 + 10;
      content.addChild(yes, no);
      y += 44 * 2 + 10;
    }
    const panelH = y + pad;
    const bg = panel(panelW, panelH, { fill: PALETTE.panelDark, alpha: 0.98, border: PALETTE.gold, radius: 10 });
    const panelRoot = new Container();
    panelRoot.addChild(bg, content);
    this.confirmLayer.addChild(panelRoot);
    panelRoot.x = this.rect.x + (this.W - panelW) / 2;
    panelRoot.y = this.rect.y + Math.max(12, (this.H - panelH) / 2);
  }
  private syncTraining() {
    const s = this.state;
    if (!s) return;
    const edge = Math.max(12, Math.min(34, this.W * 0.02));
    const lesson = s.lesson;
    if (!lesson) {
      this.lessonPanel.visible = false;
      this.lessonSig = "";
    } else {
      const sig = JSON.stringify(lesson) + this.W + this.H;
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
        const capT = text(lesson.caption, { size: 11, color: PALETTE.textDim, width: innerW });
        capT.x = pad;
        capT.y = y;
        content.addChild(capT);
        y += capT.height + 2;
        const titleT = text(lesson.title, { size: 18, title: true, color: PALETTE.goldBright, bold: true, width: innerW });
        titleT.x = pad;
        titleT.y = y;
        content.addChild(titleT);
        y += titleT.height + 4;
        const goalT = text(lesson.goal, { size: 13, color: PALETTE.cream, width: innerW });
        goalT.x = pad;
        goalT.y = y;
        content.addChild(goalT);
        y += goalT.height + 6;
        if (lesson.relicSlot) {
          const rs = 44;
          const box = new Graphics();
          box.roundRect(pad, y, rs, rs, 6).fill({ color: 0x0b222a, alpha: 0.9 }).stroke({ color: 0xc99d5e, width: 1, alpha: 0.8 });
          content.addChild(box);
          if (lesson.relicOwned) {
            const tex = this.relics.get("training");
            if (tex) {
              const sp = new Sprite(tex);
              sp.width = sp.height = rs - 8;
              sp.x = pad + 4;
              sp.y = y + 4;
              content.addChild(sp);
            }
          }
          y += rs + 6;
        } else if (lesson.detail) {
          const detailT = text(lesson.detail, { size: 13, color: PALETTE.aqua, width: innerW, bold: true });
          detailT.x = pad;
          detailT.y = y;
          content.addChild(detailT);
          y += detailT.height + 6;
        }
        let bx = pad;
        const btnW = lesson.buttons.length > 1 ? Math.max(96, (innerW - (lesson.buttons.length - 1) * 8) / lesson.buttons.length) : innerW;
        for (const b of lesson.buttons) {
          const btn = button(b.label, { style: "secondary", width: btnW, height: 34, size: 13 }, () => this.actions.onAction(b.action));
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

    const modal = s.trainingModal;
    if (!modal) {
      this.trainingMenu.visible = false;
      this.trainingMenuSig = "";
      return;
    }
    const sig = JSON.stringify(modal) + this.W + this.H;
    if (sig === this.trainingMenuSig) return;
    this.trainingMenuSig = sig;
    this.trainingMenu.removeChildren().forEach((c) => c.destroy({ children: true }));
    this.trainingMenu.visible = true;
    const dim = new Graphics();
    dim.rect(this.rect.x, this.rect.y, this.W, this.H).fill({ color: 0x02090d, alpha: 0.55 });
    this.trainingMenu.addChild(dim);
    const lessonMenuVisible = modal.kind === "lesson";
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
    if (modal.caption) holder(text(modal.caption, { size: 12, color: PALETTE.gold, bold: true, width: innerW, align: "center" }), 6);
    holder(text(modal.title, { size: 25, title: true, color: PALETTE.cream, bold: true, width: innerW, align: "center" }), 8);
    const steps = modal.steps ?? [];
    if (steps.length) {
      const sc = new Container();
      const cols = innerW < 360 ? 1 : 2;
      const cw = (innerW - (cols - 1) * 8) / cols;
      // Lay out rows using the tallest wrapped step in that row.
      let sy = 0;
      for (let i = 0; i < steps.length; i += cols) {
        const row = steps.slice(i, i + cols);
        let rowH = 0;
        row.forEach((step, j) => {
          const chip = text(step.text, { size: 12, color: step.checked ? PALETTE.good : PALETTE.text, width: cw - 12 });
          const bg = panel(cw, chip.height + 10, { fill: step.checked ? 0x123c3d : PALETTE.panelDark, alpha: 0.8, border: step.checked ? PALETTE.good : 0x9fbcb6, radius: 5 });
          const c = new Container();
          c.addChild(bg);
          chip.x = 6;
          chip.y = 5;
          c.addChild(chip);
          c.x = j * (cw + 8);
          c.y = sy;
          sc.addChild(c);
          rowH = Math.max(rowH, chip.height + 10);
        });
        sy += rowH + 6;
      }
      holder(sc, 8);
    }
    for (const line of modal.lines) {
      if (!line.trim()) continue;
      holder(text(line, { size: 14, color: PALETTE.text, width: innerW, align: "center" }), 6);
    }
    const limits = modal.limits ?? [];
    if (limits.length) {
      const grid = new Container();
      const cw = innerW / limits.length;
      limits.forEach((line, i) => {
        const tNode = text(line, { size: 12, color: PALETTE.text, width: cw - 8, align: "center" });
        const bg = panel(cw - 6, tNode.height + 12, { fill: 0x0b1d24, alpha: 0.8, border: 0x9fbcb6, radius: 5 });
        const c = new Container();
        c.addChild(bg);
        tNode.x = 4;
        tNode.y = 6;
        c.addChild(tNode);
        c.x = i * cw;
        c.y = 0;
        grid.addChild(c);
      });
      holder(grid, 8);
    }
    for (const line of modal.items ?? []) {
      const box = new Container();
      const tNode = text(line, { size: 13, color: PALETTE.text, width: innerW - 16 });
      const bg = panel(innerW, tNode.height + 14, { fill: 0x0b1d24, alpha: 0.8, border: 0x9fbcb6, radius: 6 });
      box.addChild(bg);
      tNode.x = 8;
      tNode.y = 7;
      box.addChild(tNode);
      holder(box, 6);
    }
    const buttons = [...modal.buttons];
    const primary = buttons.shift();
    if (primary) {
      holder(button(primary.label, { style: "primary", width: innerW, height: 44, size: 16 }, () => this.actions.onAction(primary.action)), 10);
    }
    const twoCol = innerW >= 320 && buttons.length > 1;
    const colW = twoCol ? (innerW - 10) / 2 : innerW;
    for (let i = 0; i < buttons.length; i += twoCol ? 2 : 1) {
      const row = new Container();
      const slice = buttons.slice(i, i + (twoCol ? 2 : 1));
      slice.forEach((b, j) => {
        const btn = button(b.label, { style: "secondary", width: colW, height: 38, size: 14 }, () => this.actions.onAction(b.action));
        btn.x = j * (colW + 10);
        btn.y = 0;
        row.addChild(btn);
      });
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
    const s = this.state;
    const m = s?.menu;
    if (!m) {
      this.menu.visible = false;
      this.menuSignature = "";
      return;
    }
    const sig = JSON.stringify(m) + this.W + this.H;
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
    const content = new Container();
    let y = pad;
    const addNode = (node: Container, gap = 10) => {
      node.x = 0;
      node.y = y;
      content.addChild(node);
      y += node.height + gap;
    };
    const holder = (child: Container, gap = 10) => {
      const h = new Container();
      h.addChild(child);
      h.height = child.height;
      addNode(h, gap);
    };
    if (m.caption) holder(text(m.caption, { size: 12, color: PALETTE.textDim, width: innerW, align: "center" }), 4);
    holder(text(m.heading, { size: 26, title: true, color: PALETTE.goldBright, width: innerW, align: "center", bold: true }), 8);
    if (m.summary) holder(text(m.summary, { size: 15, color: PALETTE.cream, width: innerW, align: "center" }), 8);
    if (m.warning) holder(text(m.warning, { size: 13, color: 0xffae89, width: innerW, align: "center" }), 8);
    if (m.lines.length) {
      const grid = new Container();
      const half = m.lines.length > 4 && innerW >= 320;
      const colW = half ? (innerW - 12) / 2 : innerW;
      if (half) {
        // Two-column rows must use the tallest wrapped line, otherwise long
        // result lines (seed/stars) overlap the next row.
        let gy = 0;
        for (let i = 0; i < m.lines.length; i += 2) {
          const left = text(m.lines[i], { size: 13, color: PALETTE.text, width: colW, align: "left" });
          left.x = 0;
          left.y = gy;
          grid.addChild(left);
          let rowH = left.height;
          if (i + 1 < m.lines.length) {
            const right = text(m.lines[i + 1], { size: 13, color: PALETTE.text, width: colW, align: "left" });
            right.x = colW + 12;
            right.y = gy;
            grid.addChild(right);
            rowH = Math.max(rowH, right.height);
          }
          gy += rowH + 6;
        }
      } else {
        let gy = 0;
        for (const line of m.lines) {
          const tNode = text(line, { size: 13, color: PALETTE.text, width: colW, align: "center" });
          tNode.x = 0;
          tNode.y = gy;
          grid.addChild(tNode);
          gy += tNode.height + 2;
        }
      }
      holder(grid, 10);
    }
    const primaries = m.buttons.filter((b) => b.style === "primary");
    const secondaries = m.buttons.filter((b) => b.style !== "primary");
    for (const b of primaries) {
      holder(button(b.label, { style: "primary", width: innerW, height: 44, size: 17 }, () => this.actions.onAction(b.id)), 10);
    }
    const twoCol = innerW >= 320 && secondaries.length > 1;
    const colW = twoCol ? (innerW - 10) / 2 : innerW;
    for (let i = 0; i < secondaries.length; i += twoCol ? 2 : 1) {
      const row = new Container();
      const slice = secondaries.slice(i, i + (twoCol ? 2 : 1));
      slice.forEach((b, j) => {
        const btn = button(b.label, { style: "secondary", width: colW, height: 38, size: 14 }, () => this.actions.onAction(b.id));
        btn.x = j * (colW + 10);
        btn.y = 0;
        row.addChild(btn);
      });
      holder(row, 8);
    }
    const panelH = y + pad - 8;
    const bg = panel(panelW, panelH, { fill: PALETTE.panelDark, alpha: 0.97, border: PALETTE.gold, radius: 10 });
    const panelRoot = new Container();
    panelRoot.addChild(bg, content);
    content.x = pad;
    content.y = 0;
    this.menu.addChild(panelRoot);
    panelRoot.x = this.rect.x + (this.W - panelW) / 2;
    panelRoot.y = this.rect.y + Math.max(12, (this.H - panelH) / 2);
  }}
