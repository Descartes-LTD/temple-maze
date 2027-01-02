/**
 * PixiJS-rendered Sanctuary hub.
 *
 * Route selection, modes, departure, trial court, workshop/crafting, codex,
 * challenge history and settings are all drawn here and driven by callbacks
 * injected by TempleApp. No hub DOM or CSS exists.
 */
import { Application, Container, Graphics, Rectangle, Sprite, Text, Texture } from "pixi.js";
import { Slider } from "@pixi/ui";
import {
  BODY_FONT,
  PALETTE,
  TITLE_FONT,
  ScrollView,
  button,
  hex,
  imageTexture,
  mix,
  panel,
  setAccessibleLabel,
  sprite,
  svgTexture,
  text,
  type UIButton,
} from "./kit";
import { icon } from "../ui";
import { relicArt } from "../procedural/relics";
import { monument } from "../procedural/illustrations";
import { styles, uniforms } from "../procedural/themes";
import { trials, type Trial } from "../../data/levels/training";
import {
  GUARDIAN_CONFIG,
  GUARDIAN_IDS,
  GRADE_KEYS,
  ITEM_TYPES,
  ITEM_NAME_KEYS,
  ITEM_DESC_KEYS,
} from "../../core/config";
import { countItems, totalItemCount } from "../../core/inventory";
import { CHALLENGE_RULES_VERSION, getChallengeBestScore, getLevelRecord } from "../../core/progress";
import { unlocked } from "../../core/save";
import type { Campaign } from "../../core/campaign";
import type { Difficulty, GuardianId, ItemStack } from "../../core/types";
import { mapSize, modes, numberOf, temples, type Temple, parameters } from "../../data/levels/campaign";
import { t, getLanguage } from "../../i18n";
import type { Soundscape } from "../procedural/audio";
import type { Preferences } from "../preferences";

const pages = ["route", "training", "workshop", "codex", "history", "settings"] as const;
type Page = (typeof pages)[number];
const h = (key: string, values?: Record<string, unknown>) => t("hub." + key, values);
const tr = (key: string, values?: Record<string, unknown>) => t("training." + key, values);
const modeName = (mode: Difficulty) => t("difficulty." + mode);
const title = (id: Temple) => t("temple." + id);
const grade = (g: number) => t(GRADE_KEYS[g]);
const itemName = (s: ItemStack) => grade(s.grade) + " · " + t(ITEM_NAME_KEYS[s.type]);
const starRow = (n: number) => "★".repeat(n) + "☆".repeat(3 - n);
const itemLabel = (s: ItemStack) => `${itemName(s)} ×${s.count}`;
const language = () => (getLanguage() === "en" ? "简体中文" : "English");
const trainingSymbols = ["coin", "lightFoot", "doll", "trap", "hammer", "speed", "key", "gem"];
const number = (n: number) => String(n + 1).padStart(2, "0");
const ICON_NAMES = [...new Set(["guard", "coin", "gem", "doll", "hammer", "pause", "move", "speed", "phase", "petrify", "trap", "lightFoot", "smoke", "key", "relic", ...ITEM_TYPES])];

export class PixiSanctuary {
  private app?: Application;
  private canvas?: HTMLCanvasElement;
  private root = new Container();
  private page: Page = "route";
  private recommend = false;
  private guide?: Temple;
  private note = "";
  private visible = false;
  private pendingShow: string | undefined;
  private generation = 0;
  private scroll?: ScrollView;
  private actions = new Map<string, () => void>();
  private recipes: ItemStack[] = [];
  private icons = new Map<string, Texture>();
  private relics = new Map<Temple, Texture>();
  private monuments = new Map<Temple, Texture>();
  private ready: Promise<void>;
  private resizeTimer = 0;
  private confirm?: { text: string; run: () => void };

  get open() {
    return this.visible;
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
    this.ready = this.init();
    if (import.meta.env.DEV) {
      const collectTexts = () => {
        const out: string[] = [];
        const walk = (node: Container) => {
          if (node instanceof Text) out.push(node.text);
          for (const child of node.children) walk(child);
        };
        walk(this.root);
        return out;
      };
      (window as unknown as Record<string, unknown>).__pixiHub = {
        press: (key: string) => this.actions.get(key)?.(),
        has: (key: string) => this.actions.has(key),
        keys: () => [...this.actions.keys()],
        page: () => this.page,
        open: () => this.visible,
        texts: collectTexts,
      };
    }
  }

  private async init() {
    await document.fonts.load("700 28px TempleSerif").catch(() => {});
    await this.ensureIcons();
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
      zIndex: "20",
      display: "none",
      touchAction: "none",
    });
    this.canvas.id = "pixi-ui";
    this.canvas.setAttribute("aria-label", t("scene.title"));
    document.body.appendChild(this.canvas);
    app.stage.addChild(this.root);
    app.stage.eventMode = "static";
    app.stage.hitArea = new Rectangle(0, 0, app.screen.width, app.screen.height);
    this.canvas.addEventListener(
      "wheel",
      (ev) => {
        if (!this.scroll?.scrollable || this.confirm) return;
        ev.preventDefault();
        this.scroll.scrollBy(ev.deltaY);
      },
      { passive: false },
    );
    window.addEventListener("resize", () => {
      if (!this.visible) return;
      window.clearTimeout(this.resizeTimer);
      this.resizeTimer = window.setTimeout(() => void this.render(), 60);
    });
    app.ticker.stop();
    if (this.pendingShow !== undefined) {
      const note = this.pendingShow;
      this.pendingShow = undefined;
      this.note = note;
      this.canvas.style.display = "block";
      app.ticker.start();
      await this.render();
    }
  }

  private async ensureIcons() {
    for (const name of ICON_NAMES) {
      if (this.icons.has(name)) continue;
      this.icons.set(name, await svgTexture(icon(name), { width: 64, color: 0xffffff }));
    }
  }

  /** Screen-reader layer is active only while the hub owns the screen. */
  setAccessibility(enabled: boolean) {
    this.app?.renderer.accessibility?.setAccessibilityEnabled(enabled);
  }
  private async ensureArt() {
    for (const id of temples) {
      if (!this.relics.has(id)) this.relics.set(id, await svgTexture(relicArt(id), { width: 128 }));
      if (!this.monuments.has(id)) this.monuments.set(id, await svgTexture(monument(id), { width: 320 }));
    }
  }
  private iconSprite(name: string, size: number, color: number) {
    const s = sprite(this.icons.get(name) ?? this.icons.get("relic")!, size, size);
    s.tint = color;
    return s;
  }
  private fitSprite(tex: Texture, width: number, maxHeight?: number) {
    const s = new Sprite(tex);
    const ratio = tex.height / tex.width;
    s.width = width;
    s.height = width * ratio;
    if (maxHeight && s.height > maxHeight) {
      s.height = maxHeight;
      s.width = maxHeight / ratio;
    }
    return s;
  }

  hide() {
    this.visible = false;
    this.confirm = undefined;
    this.page = "route";
    this.recommend = false;
    this.pendingShow = undefined;
    if (this.app && this.canvas) {
      this.canvas.style.display = "none";
      this.app.ticker.stop();
      this.clear();
    }
  }

  showCourt(note = "") {
    this.page = "training";
    this.show(note);
  }

  show(note = "") {
    this.visible = true;
    this.confirm = undefined;
    this.note = note;
    if (!this.app || !this.canvas) {
      this.pendingShow = note;
      return;
    }
    this.canvas.style.display = "block";
    if (!this.app.ticker.started) this.app.ticker.start();
    void this.render();
  }

  private clear() {
    this.generation++;
    this.actions.clear();
    this.scroll = undefined;
    this.root.removeChildren().forEach((c) => c.destroy({ children: true }));
  }

  private press(key: string) {
    if (this.confirm && key !== "confirm-yes" && key !== "confirm-no") return;
    const fn = this.actions.get(key);
    if (fn) fn();
  }

  private bind(key: string, fn: () => void) {
    this.actions.set(key, fn);
  }

  private button(
    key: string,
    label: string,
    opts: Parameters<typeof button>[1],
    fn: () => void,
    leading?: Sprite,
  ): UIButton {
    this.bind(key, fn);
    const trailing = undefined;
    return button(label, opts, () => this.press(key), { leading, trailing });
  }

  private async render() {
    if (!this.app || !this.visible) return;
    const app = this.app;
    app.resize();
    const w = app.screen.width,
      hgt = app.screen.height;
    const gen = ++this.generation;
    await this.ensureIcons();
    await this.ensureArt();
    this.actions.clear();
    const root = this.root;
    root.removeChildren().forEach((c) => c.destroy({ children: true }));
    this.scroll = undefined;
    if (gen !== this.generation || !this.visible) return;

    const margin = w < 520 ? 12 : w < 900 ? 20 : Math.max(20, (w - 1100) / 2);
    const contentW = Math.min(1100, w - margin * 2);
    const x0 = (w - contentW) / 2;
    const accent = styles[this.page === "training" ? "training" : this.page === "codex" && this.guide ? this.guide : this.c.data.temple].ink;
    const accentHex = parseInt(accent.slice(1), 16);

    // Backdrop matching the game's teal glass / gold line language.
    const bg = new Graphics();
    bg.rect(0, 0, w, hgt).fill({ color: 0x041117, alpha: 1 });
    bg.ellipse(w / 2, -hgt * 0.08, w * 0.7, hgt * 0.42).fill({ color: accentHex, alpha: 0.18 });
    bg.rect(0, 0, w, 3).fill({ color: PALETTE.gold, alpha: 0.45 });
    root.addChild(bg);

    let y = w < 520 ? 12 : 22;
    // Masthead.
    const mast = new Container();
    const emblem = new Sprite(this.relics.get(this.c.data.temple)!);
    emblem.width = emblem.height = w < 520 ? 30 : 38;
    emblem.tint = PALETTE.gold;
    emblem.alpha = 0.9;
    mast.addChild(emblem);
    const name = text(t("scene.title"), { size: w < 520 ? 22 : 30, title: true, color: PALETTE.gold, bold: true });
    name.x = emblem.width + 10;
    name.y = (emblem.height - name.height) / 2;
    mast.addChild(name);
    const cleared = temples.filter((id) => getLevelRecord(this.c.data.progress, "normal", id).bestStars).length;
    const clearedText = text(h("levels", { n: cleared }), { size: 13, color: PALETTE.text });
    const localeBtn = this.button(
      "locale",
      language(),
      { style: "secondary", size: 13, height: 34 },
      () => {
        this.changeLanguage();
      },
    );
    localeBtn.x = contentW - localeBtn.width;
    localeBtn.y = 0;
    mast.addChild(localeBtn);
    if (w >= 560) {
      clearedText.x = localeBtn.x - clearedText.width - 14;
      clearedText.y = (localeBtn.height - clearedText.height) / 2;
      mast.addChild(clearedText);
    }
    mast.x = x0;
    mast.y = y;
    root.addChild(mast);
    y += Math.max(emblem.height, localeBtn.height) + 8;

    // Tabs (three columns on narrow screens so labels stay readable).
    const tabsCols = contentW < 680 ? 3 : 6;
    const tabW = contentW / tabsCols;
    const tabH = 38;
    const tabFont = contentW < 680 ? 11 : contentW < 920 ? 12 : 14;
    pages.forEach((p, i) => {
      const row = Math.floor(i / tabsCols),
        col = i % tabsCols;
      const b = this.button(
        "page:" + p,
        h(p),
        { style: "tab", width: tabW, height: tabH, active: p === this.page, size: tabFont },
        () => {
          this.guide = undefined;
          this.page = p;
          this.recommend = false;
          this.show();
        },
      );
      b.x = x0 + col * tabW;
      b.y = y + row * tabH;
      root.addChild(b);
    });
    const tabRows = Math.ceil(pages.length / tabsCols);
    y += tabRows * tabH + 2;
    const rule = new Graphics();
    rule.rect(x0, y - 2, contentW, 1).fill({ color: PALETTE.gold, alpha: 0.18 });
    root.addChild(rule);
    y += 8;

    // Warnings / notes / intro first-run fade.
    if (this.c.store.warning) {
      const warn = text(h(this.c.store.warning), { size: 13, color: 0xffae89, width: contentW });
      warn.x = x0;
      warn.y = y;
      root.addChild(warn);
      y += warn.height + 4;
    }
    if (this.note) {
      const note = text(this.note, { size: 13, color: PALETTE.aqua, width: contentW });
      note.x = x0;
      note.y = y;
      root.addChild(note);
      y += note.height + 4;
    }

    const scrollTop = y + 4;
    const scrollH = Math.max(80, hgt - scrollTop - 14);
    const scroll = new ScrollView(contentW, scrollH);
    scroll.x = x0;
    scroll.y = scrollTop;
    this.scroll = scroll;
    root.addChild(scroll);

    let content: { node: Container; height: number };
    try {
      switch (this.page) {
        case "route":
          content = await this.routeContent(contentW);
          break;
        case "training":
          content = this.trainingContent(contentW);
          break;
        case "workshop":
          content = this.workshopContent(contentW);
          break;
        case "codex":
          content = await this.codexContent(contentW);
          break;
        case "history":
          content = this.historyContent(contentW);
          break;
        default:
          content = await this.settingsContent(contentW);
      }
    } catch (error) {
      console.error("[pixi-hub] page failed", error);
      content = { node: new Container(), height: 40 };
      const err = text(String(error), { size: 12, color: PALETTE.bad, width: contentW });
      content.node.addChild(err);
      content.height = err.height + 8;
    }
    if (gen !== this.generation || !this.visible) return;
    scroll.setContent(content.node, content.height);
    if (this.confirm) {
      root.addChild(this.confirmOverlay(w, hgt));
    }
    if (!this.app.ticker.started) this.app.ticker.start();
    this.app.render();
  }

  private confirmOverlay(w: number, hgt: number) {
    const layer = new Container();
    const dim = new Graphics();
    dim.rect(0, 0, w, hgt).fill({ color: 0x02090d, alpha: 0.74 });
    dim.eventMode = "static";
    dim.cursor = "default";
    layer.addChild(dim);
    const panelW = Math.min(460, w - 32);
    const pad = 20;
    const innerW = panelW - pad * 2;
    const content = new Container();
    let y = pad;
    const message = text(this.confirm!.text, { size: 15, color: PALETTE.cream, width: innerW, align: "center" });
    message.x = pad;
    message.y = y;
    content.addChild(message);
    y += message.height + 16;
    const twoCol = innerW >= 290;
    const btnW = twoCol ? (innerW - 10) / 2 : innerW;
    const yes = this.button(
      "confirm-yes",
      t("scene.confirmYes"),
      { style: "primary", width: btnW, height: 44, size: 15 },
      () => {
        const run = this.confirm?.run;
        this.confirm = undefined;
        run?.();
      },
    );
    const no = this.button(
      "confirm-no",
      t("scene.confirmNo"),
      { style: "secondary", width: btnW, height: 44, size: 15 },
      () => {
        this.confirm = undefined;
        void this.render();
      },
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
    panelRoot.x = (w - panelW) / 2;
    panelRoot.y = Math.max(12, (hgt - panelH) / 2);
    layer.addChild(panelRoot);
    return layer;
  }

  /* ----------------------------- helpers ----------------------------- */

  private column(w: number) {
    const node = new Container();
    let y = 0;
    const add = (child: Container, x = 0, gap = 8) => {
      child.x = x;
      child.y = y;
      node.addChild(child);
      y += child.height + gap;
      return child;
    };
    const space = (amount: number) => {
      y += amount;
    };
    return { node, add, space, height: () => Math.max(1, y) };
  }

  private panelBlock(w: number, hgt: number, opts?: { fill?: number; accent?: number }) {
    const p = panel(w, hgt, { fill: opts?.fill ?? PALETTE.panel, alpha: 0.9, border: 0x9fbcb6, radius: 8 });
    if (opts?.accent !== undefined) {
      const bar = new Graphics();
      bar.rect(0, 0, 3, hgt).fill({ color: opts.accent, alpha: 0.9 });
      p.addChild(bar);
    }
    return p;
  }

  /* ----------------------------- route ----------------------------- */

  private async routeContent(w: number) {
    const { progress, mode, temple } = this.c.data;
    const col = this.column(w);
    const head = new Container();
    const heading = text(h("home"), { size: 25, title: true, color: PALETTE.gold });
    heading.y = 2;
    head.addChild(heading);
    const modeRow = new Container();
    let mx = 0;
    for (const m of modes) {
      const b = this.button(
        "mode:" + m,
        modeName(m),
        { style: "secondary", width: 84, height: 34, active: m === mode, size: 13 },
        () => {
          if (!unlocked(progress, m, temple)) return;
          this.c.select(m, temple);
          this.show();
        },
      );
      if (!unlocked(progress, m, temple)) b.setDisabled?.(true);
      b.x = mx;
      mx += b.width + 8;
      modeRow.addChild(b);
    }
    if (w < 640) {
      head.addChild(heading);
      modeRow.y = heading.height + 6;
      head.addChild(modeRow);
      head.height = modeRow.y + 34;
    } else {
      modeRow.x = w - modeRow.width;
      modeRow.y = 4;
      head.addChild(modeRow);
    }
    col.add(head, 0, 10);

    if (this.recommend) {
      const dep = await this.departureContent(w);
      col.add(dep.node, 0, 10);
      const rec = new Container();
      const recBtn = this.button(
        "goto:training",
        t("training.recommend") + " ›",
        { style: "secondary", size: 13, height: 36 },
        () => {
          this.page = "training";
          this.recommend = false;
          this.show();
        },
        this.iconSprite("relic", 18, PALETTE.aqua),
      );
      recBtn.x = 0;
      recBtn.y = 0;
      rec.addChild(recBtn);
      rec.height = recBtn.height;
      col.add(rec, 0, 10);
    } else {
      const gate = text(h(unlocked(progress, "hard", "qin") ? "open" : "normalGate"), {
        size: 14,
        color: PALETTE.text,
        width: w,
      });
      col.add(gate, 0, 10);
    }

    // Temple cards.
    const cols = w >= 900 ? 5 : w >= 640 ? 3 : 1;
    const gap = 12;
    const cardW = (w - gap * (cols - 1)) / cols;
    for (let i = 0; i < temples.length; i += cols) {
      const row = new Container();
      let rowH = 0;
      for (let j = 0; j < cols && i + j < temples.length; j++) {
        const id = temples[i + j];
        const card = await this.templeCard(id, cardW);
        card.x = j * (cardW + gap);
        row.addChild(card);
        rowH = Math.max(rowH, card.height);
      }
      row.height = rowH;
      col.add(row, 0, gap);
    }

    if (!this.recommend) {
      const dep = await this.departureContent(w);
      col.add(dep.node, 0, 10);
      const ruleText = text(h("rule"), { size: 13, color: PALETTE.textDim, width: w });
      col.add(ruleText, 0, 4);
    }
    return { node: col.node, height: col.height() };
  }

  private async templeCard(id: Temple, cardW: number) {
    const { progress, mode, temple } = this.c.data;
    const r = getLevelRecord(progress, mode, id);
    const lock = !unlocked(progress, mode, id);
    const card = new Container();
    const w = cardW,
      isRow = cardW > 360;
    const artW = Math.min(isRow ? 84 : w * 0.62, 170);
    const art = this.fitSprite(this.monuments.get(id)!, isRow ? 84 : artW);
    const stageText = text(h("stage", { n: numberOf(id) }), {
      size: 11,
      color: parseInt(styles[id].highlight.slice(1), 16),
    });
    const name = text(title(id), { size: isRow ? 18 : 16, title: true, color: 0xffe2b0, width: isRow ? w - artW - 30 : w - 16, align: "center" });
    const status = text(lock ? h("nextGate") : starRow(r.bestStars), { size: 13, color: lock ? 0x8ea2a1 : PALETTE.gold, width: isRow ? w - artW - 30 : w - 16, align: "center" });
    const borderText = !lock && r.border !== "none" ? text(t("border." + r.border), { size: 11, color: PALETTE.textDim }) : undefined;
    const innerH = isRow ? Math.max(art.height, name.height + status.height + 28) : art.height + stageText.height + name.height + status.height + (borderText?.height ?? 0) + 44;
    const cardH = innerH + 22;
    const g = new Graphics();
    g.roundRect(0, 0, w, cardH, 8)
      .fill({ color: mix(parseInt(styles[id].ink.slice(1), 16), PALETTE.panel, 0.35), alpha: lock ? 0.45 : 0.9 })
      .stroke({ color: id === temple ? PALETTE.gold : 0x9fbcb6, width: id === temple ? 2 : 1, alpha: id === temple ? 0.9 : 0.35 });
    card.addChild(g);
    if (lock) card.alpha = 0.6;
    if (isRow) {
      art.x = 10;
      art.y = (cardH - art.height) / 2;
      card.addChild(art);
      stageText.x = art.x + art.width + 10;
      stageText.y = 12;
      card.addChild(stageText);
      name.x = stageText.x;
      name.y = stageText.y + stageText.height + 2;
      name.style.align = "left";
      card.addChild(name);
      status.x = stageText.x;
      status.y = name.y + name.height + 2;
      status.style.align = "left";
      card.addChild(status);
      if (borderText) {
        borderText.x = stageText.x;
        borderText.y = status.y + status.height + 2;
        card.addChild(borderText);
      }
    } else {
      art.x = (w - art.width) / 2;
      art.y = 10;
      card.addChild(art);
      stageText.x = w / 2 - stageText.width / 2;
      stageText.y = art.y + art.height + 6;
      card.addChild(stageText);
      name.x = (w - name.width) / 2;
      name.y = stageText.y + stageText.height + 2;
      name.style.align = "center";
      card.addChild(name);
      status.x = (w - status.width) / 2;
      status.y = name.y + name.height + 2;
      card.addChild(status);
      if (borderText) {
        borderText.x = w / 2 - borderText.width / 2;
        borderText.y = status.y + status.height + 2;
        card.addChild(borderText);
      }
    }
    card.height = cardH;
    if (!lock) {
      card.eventMode = "static";
      card.cursor = "pointer";
      card.hitArea = new Rectangle(0, 0, w, cardH);
      const label = `${stageText.text} · ${name.text} · ${status.text}`;
      setAccessibleLabel(card, label);
      card.on("pointertap", () => {
        this.c.select(mode, id);
        this.show();
      });
    }
    return card;
  }

  private async departureContent(w: number) {
    const { mode, temple, progress, pack } = this.c.data;
    const r = getLevelRecord(progress, mode, temple);
    const size = mapSize(temple, mode);
    const node = new Container();
    const narrow = w < 560;
    const panelPad = 18;
    const accent = styles[temple].ink;
    const titleText = text(`${title(temple)} · ${size} × ${size}`, { size: 17, title: true, color: PALETTE.cream, bold: true, width: w - panelPad * 2 });
    const lines: string[] = [];
    if (this.recommend) {
      lines.push(h("welcomeGoal"), h("welcomeControls"));
    } else {
      lines.push(t("templeInfo." + temple));
      lines.push(
        `${h("items", { n: pack.length, max: this.c.slots })} · ${h("max", { grade: grade(this.c.cap) })} · ${t(
          r.relicObtained ? "hud.relicObtained" : r.keyStored ? "hud.keyHeld" : "hud.keyNone",
        )}`,
      );
      lines.push(
        mode === "challenge"
          ? h("challenge", { par: parameters(temple, mode).parTimeSeconds })
          : `${h("best")} · ${r.bestScore}`,
      );
    }
    const textW = narrow ? w - panelPad * 2 : w - panelPad * 2 - 190;
    const body = lines.map((line, i) =>
      text(line, {
        size: 13,
        color: this.recommend && i === 0 ? 0xffe4ad : i === 0 ? PALETTE.text : PALETTE.text,
        width: textW,
      }),
    );
    const departBtn = this.button("depart", h("go") + " ›", { style: "primary", width: narrow ? w - panelPad * 2 : 170, height: 48, size: 18 }, () => this.depart());
    const textH = titleText.height + body.reduce((s, n) => s + n.height + 4, 0);
    const blockH = panelPad * 2 + (narrow ? textH + departBtn.height + 12 : Math.max(textH + 6, departBtn.height));
    const bg = this.panelBlock(w, blockH, { fill: mix(parseInt(accent.slice(1), 16), PALETTE.panel, 0.55), accent: parseInt(styles[temple].highlight.slice(1), 16) });
    node.addChild(bg);
    let ty = panelPad;
    titleText.x = panelPad;
    titleText.y = ty;
    node.addChild(titleText);
    ty += titleText.height + 6;
    body.forEach((line) => {
      line.x = panelPad;
      line.y = ty;
      node.addChild(line);
      ty += line.height + 4;
    });
    if (narrow) {
      departBtn.x = panelPad;
      departBtn.y = ty + 6;
    } else {
      departBtn.x = w - panelPad - departBtn.width;
      departBtn.y = (blockH - departBtn.height) / 2;
    }
    node.addChild(departBtn);
    node.height = blockH;
    return { node, height: blockH };
  }

  /* ----------------------------- training ----------------------------- */

  private trainingContent(w: number) {
    const marks = this.c.data.progress.trainingCompleted;
    const done = marks.filter(Boolean).length;
    const next = trials.find((_, i) => !marks[i]);
    const col = this.column(w);
    const head = new Container();
    const heading = text(h("training"), { size: 25, title: true, color: PALETTE.gold });
    head.addChild(heading);
    const prog = text(tr("progress", { done }), { size: 14, color: PALETTE.aqua });
    prog.x = w - prog.width;
    prog.y = 8;
    if (w >= 420) head.addChild(prog);
    col.add(head, 0, 2);
    col.add(text(tr(next ? "choose" : "ready"), { size: 14, color: PALETTE.text, width: w }), 0, 8);

    // Court portal: concentric rings and eight trial diamonds.
    const portal = new Container();
    const g = new Graphics();
    const cx = w / 2,
      cy = 108;
    g.circle(cx, cy, 86).fill({ color: 0x09242a, alpha: 0.85 }).stroke({ color: PALETTE.gold, width: 1, alpha: 0.45 });
    g.circle(cx, cy, 72).fill({ color: 0x09242a, alpha: 0.9 }).stroke({ color: PALETTE.gold, width: 1, alpha: 0.25 });
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4 - Math.PI / 2;
      const px = cx + Math.cos(a) * 56,
        py = cy + Math.sin(a) * 56;
      g.poly([px, py - 6, px + 6, py, px, py + 6, px - 6, py]).fill({
        color: marks[i] ? 0x74f8cf : 0x735433,
        alpha: 0.95,
      });
    }
    g.circle(cx, cy, 35).fill({ color: 0x15403e, alpha: 0.95 }).stroke({ color: 0x7bf4d8, width: 1.5, alpha: 0.8 });
    portal.addChild(g);
    const count = text(`${done}/8`, { size: 22, color: 0xffdfa0, title: true, bold: true });
    count.x = cx - count.width / 2;
    count.y = cy - count.height / 2;
    portal.addChild(count);
    const portalHead = new Container();
    const suggest = next
      ? this.button("trial:" + next, tr("suggest", { n: number(trials.indexOf(next)) }) + " ›", { style: "secondary", height: 34, size: 13 }, () => this.train(next))
      : this.button("page:route", h("back") + " ›", { style: "secondary", height: 34, size: 13 }, () => {
          this.page = "route";
          this.show();
        });
    portal.height = cy + 86 + 8;
    col.add(portal, 0, 8);
    col.add(suggest, (w - suggest.width) / 2, 8);

    const cols = w >= 820 ? 4 : w >= 480 ? 2 : 1;
    const gap = 10;
    const cellW = (w - gap * (cols - 1)) / cols;
    const cellH = 62;
    for (let i = 0; i < trials.length; i += cols) {
      const row = new Container();
      for (let j = 0; j < cols && i + j < trials.length; j++) {
        const k = i + j;
        const id = trials[k];
        const ico = this.iconSprite(trainingSymbols[k], 22, marks[k] ? PALETTE.good : PALETTE.gold);
        const b = this.button(
          "trial:" + id,
          `${number(k)} ${marks[k] ? "✓ " + tr("done") : ""}\n${tr(id + ".name")}`,
          { style: "secondary", width: cellW, height: cellH, size: 13, wrap: true, align: "left" },
          () => this.train(id),
          ico,
        );
        b.x = j * (cellW + gap);
        row.addChild(b);
      }
      row.height = cellH;
      col.add(row, 0, gap);
    }
    col.add(text(tr("safe"), { size: 13, color: PALETTE.textDim, width: w }), 0, 4);
    return { node: col.node, height: col.height() };
  }

  /* ----------------------------- workshop ----------------------------- */

  private workshopContent(w: number) {
    const col = this.column(w);
    const heading = text(h("workshop"), { size: 25, title: true, color: PALETTE.gold });
    col.add(heading, 0, 4);
    if (!this.c.workshopOpen) {
      const sheet = new Container();
      const msg = text(h("unlockBench"), { size: 15, color: PALETTE.text, width: w - 32 });
      const bg = this.panelBlock(w, msg.height + 32);
      msg.x = 16;
      msg.y = 16;
      sheet.addChild(bg, msg);
      sheet.height = msg.height + 32;
      col.add(sheet, 0, 8);
      return { node: col.node, height: col.height() };
    }
    col.add(text(h("move"), { size: 14, color: PALETTE.text, width: w }), 0, 8);
    const { locker, pack } = this.c.data;
    const items = [...locker, ...pack];
    this.recipes = [...new Map(items.map((item) => [item.type + item.grade, item])).values()];

    const cols = w >= 780 ? 3 : 1;
    const gap = 12;
    const colW = (w - gap * (cols - 1)) / cols;
    const sections: { key: string; title: string; content: Container; height: number }[] = [];
    const stacks = (from: "locker" | "pack") => {
      const list = this.c.data[from];
      const node = new Container();
      const titleNode = text(h(from), { size: 16, title: true, color: PALETTE.gold });
      node.addChild(titleNode);
      let y = titleNode.height + 8;
      list.forEach((s, i) => {
        const ico = this.iconSprite(s.type, 20, PALETTE.gold);
        const b = this.button(
          "from:" + from + ":" + i,
          itemLabel(s) + (from === "locker" ? " →" : " ←"),
          { style: "secondary", width: colW - 24, size: 13, wrap: true, align: "left" },
          () => {
            if (!this.c.transfer(from, i)) this.show(h("blocked"));
            else this.show();
          },
          ico,
        );
        if (s.grade > this.c.cap) b.setDisabled?.(true);
        b.x = 0;
        b.y = y;
        node.addChild(b);
        y += b.height + 6;
      });
      if (!list.length) {
        const empty = text(h("empty"), { size: 13, color: PALETTE.textDim });
        empty.x = 0;
        empty.y = y;
        node.addChild(empty);
        y += empty.height + 4;
      }
      const vacant = from === "pack" ? Math.max(0, this.c.slots - pack.length) : 0;
      for (let i = 0; i < vacant; i++) {
        const dash = new Graphics();
        dash.roundRect(0, 0, colW - 24, 32, 6).stroke({ color: 0x688482, width: 1, alpha: 0.55 });
        dash.x = 0;
        dash.y = y;
        node.addChild(dash);
        y += 38;
      }
      const sheetH = y + 16;
      const bg = this.panelBlock(colW, sheetH);
      bg.zIndex = 0;
      node.addChildAt(bg, 0);
      titleNode.x = 12;
      titleNode.y = 12;
      // Re-flow children below the title.
      for (const child of node.children) {
        if (child === bg || child === titleNode) continue;
        child.y += 12;
        child.x += 12;
      }
      node.height = sheetH;
      return node;
    };

    const lockerNode = stacks("locker");
    const packNode = stacks("pack");

    // Crafting bench.
    const bench = new Container();
    const benchTitle = text(h("bench"), { size: 16, title: true, color: PALETTE.gold });
    bench.addChild(benchTitle);
    let by = benchTitle.height + 4;
    const capText = text(`${h("max", { grade: grade(this.c.cap) })}`, { size: 12, color: PALETTE.textDim });
    capText.y = by;
    bench.addChild(capText);
    by += capText.height + 4;
    const hint = text(h("craftHint"), { size: 13, color: PALETTE.text, width: colW - 24 });
    hint.y = by;
    bench.addChild(hint);
    by += hint.height + 8;
    this.recipes.forEach((s, i) => {
      const a = countItems(locker, s.type, s.grade),
        b = countItems(pack, s.type, s.grade);
      if (s.grade === 4) return;
      const ok = a + b >= 3 && s.grade < this.c.cap;
      const ico = this.iconSprite(s.type, 20, PALETTE.gold);
      const label = `${itemName(s)} ×3 → ${grade((s.grade + 1) as ItemStack["grade"])}\n${h("materials", { a, b })}`;
      const btn = this.button(
        "recipe:" + i,
        label,
        { style: "secondary", width: colW - 24, size: 13, wrap: true, align: "left" },
        () => {
          const recipe = this.recipes[i];
          if (this.c.craft(recipe)) this.show(h("made", { item: itemName({ ...recipe, grade: (recipe.grade + 1) as ItemStack["grade"] }) }));
          else this.show(h("blocked"));
        },
        ico,
      );
      if (!ok) btn.setDisabled?.(true);
      btn.y = by;
      bench.addChild(btn);
      by += btn.height + 6;
    });
    const benchH = by + 16;
    const benchBg = this.panelBlock(colW, benchH);
    bench.addChildAt(benchBg, 0);
    benchTitle.x = 12;
    benchTitle.y = 12;
    capText.x += 12;
    hint.x = 12;
    for (const child of bench.children) {
      if (child === benchBg || child === benchTitle) continue;
      child.x += 12;
      child.y += 12;
    }
    bench.height = benchH;

    sections.push({ key: "locker", title: h("locker"), content: lockerNode, height: lockerNode.height });
    sections.push({ key: "pack", title: h("pack"), content: packNode, height: packNode.height });
    sections.push({ key: "bench", title: h("bench"), content: bench, height: bench.height });
    if (cols === 1) {
      for (const s of sections) col.add(s.content, 0, gap);
    } else {
      const row = new Container();
      sections.forEach((s, i) => {
        s.content.x = i * (colW + gap);
        s.content.y = 0;
        row.addChild(s.content);
      });
      row.height = Math.max(...sections.map((s) => s.height));
      col.add(row, 0, gap);
    }
    return { node: col.node, height: col.height() };
  }

  /* ----------------------------- codex ----------------------------- */

  private async codexContent(w: number) {
    const s = this.c.data;
    const guide = this.guide ?? s.temple;
    const col = this.column(w);

    const card = (art: Sprite, name: string, body: string) => {
      const node = new Container();
      const pad = 12;
      const artSize = 46;
      const textW = w >= 760 ? 280 : w - pad * 2 - artSize - 12;
      const nameT = text(name, { size: 15, title: true, color: PALETTE.gold, width: textW });
      const bodyT = text(body, { size: 12, color: PALETTE.text, width: textW });
      const inner = Math.max(artSize, nameT.height + bodyT.height + 4);
      const bg = panel(0, 0);
      node.addChild(bg);
      art.width = art.height = artSize;
      art.x = pad;
      art.y = pad;
      node.addChild(art);
      nameT.x = pad + artSize + 10;
      nameT.y = pad;
      node.addChild(nameT);
      bodyT.x = nameT.x;
      bodyT.y = nameT.y + nameT.height + 2;
      node.addChild(bodyT);
      const cardW = w >= 760 ? (w - 12) / 2 : w;
      const cardH = inner + pad * 2;
      bg.clear();
      bg.roundRect(0, 0, cardW, cardH, 8).fill({ color: PALETTE.panel, alpha: 0.72 }).stroke({ color: 0x9fbcb6, width: 1, alpha: 0.32 });
      if (w >= 760) nameT.style.wordWrapWidth = bodyT.style.wordWrapWidth = cardW - pad * 2 - artSize - 10;
      node.height = cardH;
      return node;
    };

    // Relic collection.
    const relicCards: Container[] = [];
    let codexCols = w >= 760 ? 2 : 1;
    let cardW = codexCols === 2 ? (w - 12) / 2 : w;
    for (const id of temples) {
      const found = modes.some((mode) => getLevelRecord(s.progress, mode, id).relicObtained);
      const art = new Sprite(found ? this.relics.get(id)! : this.icons.get("relic")!);
      if (!found) art.tint = PALETTE.gold;
      const c = card(
        art,
        found ? t("relic." + id) : title(id),
        found ? t("relicInfo." + id) + " " + h("relicEffect") : h("relicHint"),
      );
      relicCards.push(c);
    }
    relicCards.push(card(this.iconSprite("hammer", 46, PALETTE.gold), h("tool"), h("toolInfo")));
    for (const type of ITEM_TYPES) {
      const art = this.iconSprite(type, 46, s.discovered.includes(type) ? PALETTE.aqua : 0x6d8583);
      relicCards.push(
        card(art, t(ITEM_NAME_KEYS[type]), s.discovered.includes(type) ? t(ITEM_DESC_KEYS[type]) : h("itemHint")),
      );
    }
    for (let i = 0; i < relicCards.length; i += codexCols) {
      const row = new Container();
      let rowH = 0;
      for (let j = 0; j < codexCols && i + j < relicCards.length; j++) {
        const c = relicCards[i + j];
        c.x = j * (cardW + 12);
        row.addChild(c);
        rowH = Math.max(rowH, c.height);
      }
      row.height = rowH;
      col.add(row, 0, 10);
    }

    // Guardian guide.
    col.add(text(h("guardians"), { size: 23, title: true, color: PALETTE.gold }), 0, 4);
    col.add(text(h("guardianHint"), { size: 13, color: PALETTE.text, width: w }), 0, 8);
    const tabsCols = w < 520 ? 3 : 5;
    const tabW = w / tabsCols;
    const tabContainer = new Container();
    temples.forEach((id, i) => {
      const b = this.button(
        "guide:" + id,
        title(id),
        { style: "secondary", width: tabW - 6, height: 36, active: guide === id, size: 12 },
        () => {
          this.guide = id;
          this.show();
        },
      );
      b.x = (i % tabsCols) * tabW;
      b.y = Math.floor(i / tabsCols) * 42;
      tabContainer.addChild(b);
    });
    tabContainer.height = Math.ceil(temples.length / tabsCols) * 42;
    col.add(tabContainer, 0, 8);

    const story = new Container();
    const storyArt = this.fitSprite(this.monuments.get(guide)!, Math.min(120, w * 0.28));
    storyArt.x = 0;
    storyArt.y = 0;
    story.addChild(storyArt);
    const storyText = text(t("story." + guide), { size: 14, color: 0xffe2b0, width: Math.max(160, w - storyArt.width - 16) });
    storyText.x = storyArt.width + 14;
    storyText.y = 0;
    story.addChild(storyText);
    story.height = Math.max(storyArt.height, storyText.height);
    col.add(story, 0, 12);

    const guardCols = w >= 760 ? 2 : 1;
    const guardW = guardCols === 2 ? (w - 12) / 2 : w;
    for (let i = 0; i < GUARDIAN_IDS.length; i += guardCols) {
      const row = new Container();
      let rowH = 0;
      for (let j = 0; j < guardCols && i + j < GUARDIAN_IDS.length; j++) {
        const role = GUARDIAN_IDS[i + j];
        const idx = GUARDIAN_IDS.indexOf(role);
        const guard = GUARDIAN_CONFIG[role];
        let portraitSprite: Sprite;
        try {
          const tex = await imageTexture(this.portrait(guide, role));
          portraitSprite = this.fitSprite(tex, 84, 84);
        } catch {
          portraitSprite = this.iconSprite("guard", 64, parseInt(guard.color.slice(1), 16));
        }
        const cardC = new Container();
        const pad = 12;
        const textW = guardW - pad * 2 - portraitSprite.width - 12;
        const nameT = text(
          `${t("skins." + uniforms[guide][idx])} · ${t(guard.nameKey)}`,
          { size: 15, title: true, color: parseInt(guard.color.slice(1), 16), width: textW },
        );
        const descT = text(t("guardian." + role + ".desc"), { size: 12, color: PALETTE.text, width: textW });
        const hgt = Math.max(portraitSprite.height, nameT.height + descT.height + 4) + pad * 2;
        const bg = panel(guardW, hgt, { fill: PALETTE.panel, alpha: 0.72, border: 0x9fbcb6, radius: 8 });
        cardC.addChild(bg);
        portraitSprite.x = pad;
        portraitSprite.y = pad;
        cardC.addChild(portraitSprite);
        nameT.x = pad + portraitSprite.width + 12;
        nameT.y = pad;
        cardC.addChild(nameT);
        descT.x = nameT.x;
        descT.y = nameT.y + nameT.height + 2;
        cardC.addChild(descT);
        cardC.height = hgt;
        cardC.x = j * (guardW + 12);
        row.addChild(cardC);
        rowH = Math.max(rowH, hgt);
      }
      row.height = rowH;
      col.add(row, 0, 10);
    }
    return { node: col.node, height: col.height() };
  }

  /* ----------------------------- history ----------------------------- */

  private historyContent(w: number) {
    const { progress, bestEquipment } = this.c.data;
    const col = this.column(w);
    col.add(text(h("historyHint"), { size: 14, color: PALETTE.text, width: w }), 0, 10);
    const entries = Object.entries(progress.challengeScores).reverse();
    let count = 0;
    for (const [key, score] of entries) {
      const [version, id, num] = key.split(":");
      const temple = temples.find((t) => t === id);
      if (!temple || !/^[0-9.]+$/.test(version) || !/^\d+$/.test(num) || +num > 0xffffffff) continue;
      count++;
      const gear = bestEquipment[key];
      const info = gear
        ? [
            gear.items.map(itemLabel).join(", ") || h("empty"),
            t(
              gear.relicAlreadyObtained
                ? "hud.relicObtained"
                : gear.carriedKey
                  ? "hud.keyHeld"
                  : "hud.keyNone",
            ),
          ].join(" · ")
        : "";
      const node = new Container();
      const pad = 14;
      const retry =
        version === CHALLENGE_RULES_VERSION && unlocked(progress, "challenge", temple)
          ? this.button(
              "seed:" + id + ":" + num,
              t("hud.retrySameSeed"),
              { style: "secondary", size: 13, height: 34 },
              () => {
                this.c.select("challenge", temple);
                this.depart(Number(num));
              },
            )
          : undefined;
      const textW = w - pad * 2 - (retry ? retry.width + 12 : 0) - 100;
      const titleT = text(`${title(temple)} · ${t("hud.seedValue", { seed: num })}`, {
        size: 15,
        title: true,
        color: PALETTE.cream,
        width: Math.max(100, textW),
      });
      const infoT = text(`${h("version", { version })}${info ? " · " + info : ""}`, {
        size: 12,
        color: PALETTE.text,
        width: Math.max(100, textW),
      });
      const scoreT = text(String(Math.round(score)), { size: 20, title: true, color: PALETTE.gold });
      const hgt = pad * 2 + titleT.height + infoT.height + 4;
      const bg = panel(w, hgt, { fill: PALETTE.panel, alpha: 0.82, border: 0x9fbcb6, radius: 8 });
      node.addChild(bg);
      titleT.x = pad;
      titleT.y = pad;
      node.addChild(titleT);
      infoT.x = pad;
      infoT.y = titleT.y + titleT.height + 2;
      node.addChild(infoT);
      scoreT.x = w - pad - scoreT.width - (retry ? retry.width + 12 : 0);
      scoreT.y = (hgt - scoreT.height) / 2;
      node.addChild(scoreT);
      if (retry) {
        retry.x = w - pad - retry.width;
        retry.y = (hgt - retry.height) / 2;
        node.addChild(retry);
      }
      node.height = hgt;
      col.add(node, 0, 8);
    }
    if (!count) {
      const sheet = new Container();
      const msg = text(h("noBest"), { size: 14, color: PALETTE.text, width: w - 32 });
      const bg = panel(w, msg.height + 32, { fill: PALETTE.panel, alpha: 0.82, border: 0x9fbcb6, radius: 8 });
      msg.x = 16;
      msg.y = 16;
      sheet.addChild(bg, msg);
      sheet.height = msg.height + 32;
      col.add(sheet, 0, 8);
    }
    return { node: col.node, height: col.height() };
  }

  /* ----------------------------- settings ----------------------------- */

  private sliderRow(w: number, label: string, value: number, onInput: (value: number) => void) {
    const node = new Container();
    const labelT = text(label, { size: 14, color: PALETTE.text });
    const valueT = text(`${value}%`, { size: 14, color: PALETTE.aqua });
    const labelRoom = w < 520 ? 0 : 210;
    const trackW = Math.max(110, Math.min(320, w - labelRoom - 58));
    const trackX = labelRoom ? Math.min(w - trackW - 58, labelRoom) : 0;
    valueT.x = trackX + trackW + 10;
    valueT.y = 4;
    node.addChild(labelT, valueT);
    const bg = new Graphics();
    const fill = new Graphics();
    const knob = new Graphics();
    bg.roundRect(0, 0, trackW, 8, 4).fill({ color: 0x1a3b43, alpha: 0.95 }).stroke({ color: 0x9fbcb6, width: 1, alpha: 0.3 });
    fill.roundRect(0, 0, trackW, 8, 4).fill({ color: PALETTE.gold, alpha: 0.9 });
    knob.circle(9, 9, 9).fill({ color: PALETTE.goldBright, alpha: 1 }).stroke({ color: 0x4a3a1c, width: 1.5, alpha: 0.8 });
    const slider = new Slider({
      bg,
      fill,
      slider: knob,
      min: 0,
      max: 100,
      value,
      step: 1,
      width: trackW,
      height: 8,
    });
    let current = value;
    let volumeDown: Container | undefined;
    let volumeUp: Container | undefined;
    const refreshLabels = () => {
      if (volumeDown) setAccessibleLabel(volumeDown, `${t("scene.volumeDown")} · ${label} ${current}%`);
      if (volumeUp) setAccessibleLabel(volumeUp, `${t("scene.volumeUp")} · ${label} ${current}%`);
    };
    const step = (delta: number) => {
      const next = Math.max(0, Math.min(100, Math.round(current + delta)));
      if (next === current) return;
      current = next;
      slider.value = next;
      valueT.text = next + "%";
      onInput(next);
      refreshLabels();
    };
    slider.onChange.connect((v) => {
      current = Math.round(v);
      valueT.text = current + "%";
      onInput(v);
      refreshLabels();
    });
    slider.onUpdate.connect((v) => {
      current = Math.round(v);
      valueT.text = current + "%";
      refreshLabels();
    });
    slider.x = trackX;
    slider.y = labelRoom ? 0 : 24;
    node.addChild(slider);
    volumeDown = new Container();
    volumeDown.hitArea = new Rectangle(-100, -100, 1, 1);
    volumeDown.eventMode = "static";
    volumeDown.on("pointertap", () => step(-5));
    volumeUp = new Container();
    volumeUp.hitArea = new Rectangle(-100, -100, 1, 1);
    volumeUp.eventMode = "static";
    volumeUp.on("pointertap", () => step(5));
    setAccessibleLabel(volumeDown, `${t("scene.volumeDown")} · ${label} ${current}%`);
    setAccessibleLabel(volumeUp, `${t("scene.volumeUp")} · ${label} ${current}%`);
    node.addChild(volumeDown, volumeUp);
    node.height = labelRoom ? 28 : 24 + 28;
    return node;
  }

  private async settingsContent(w: number) {
    const col = this.column(w);
    col.add(text(h("settings"), { size: 25, title: true, color: PALETTE.gold }), 0, 6);
    col.add(text(`${t("hud.language")} · ${getLanguage() === "en" ? "English" : "简体中文"}`, { size: 14, color: PALETTE.text, width: w }), 0, 4);
    col.add(text(`${t("scene.controls")} ${h("drop")}`, { size: 14, color: PALETTE.text, width: w }), 0, 4);
    col.add(text(h("local"), { size: 14, color: PALETTE.text, width: w }), 0, 10);

    const sound = this.button(
      "sound",
      t(this.audio.enabled ? "scene.soundOn" : "scene.soundOff"),
      { style: "secondary", size: 14 },
      () => {
        this.audio.toggle();
        this.show();
      },
    );
    col.add(sound, 0, 10);

    const sheet = new Container();
    const pad = 14;
    const bg = new Graphics();
    let y = pad;
    const add = (child: Container) => {
      child.x = pad;
      child.y = y;
      sheet.addChild(child);
      y += child.height + 10;
    };
    const music = this.sliderRow(w - pad * 2, t("scene.musicVolume"), this.preferences.musicVolume, (v) => {
      this.preferences.set("musicVolume", v);
      this.audio.applyVolumes();
    });
    add(music);
    const sfx = this.sliderRow(w - pad * 2, t("scene.sfxVolume"), this.preferences.sfxVolume, (v) => {
      this.preferences.set("sfxVolume", v);
      this.audio.applyVolumes();
    });
    add(sfx);
    const check = (key: "motion" | "symbols", label: string, value: boolean, hint?: string) => {
      const node = new Container();
      const box = new Graphics();
      const paint = (v: boolean) => {
        box.clear();
        box.roundRect(0, 2, 20, 20, 4).fill({ color: v ? PALETTE.gold : PALETTE.panelDark, alpha: 0.95 }).stroke({ color: v ? PALETTE.goldBright : 0x9fbcb6, width: 1, alpha: 0.6 });
        if (v) {
          box.moveTo(4, 12).lineTo(9, 17).lineTo(16, 7).stroke({ color: PALETTE.buttonInk, width: 2.2, alpha: 1 });
        }
      };
      paint(value);
      const labelT = text(label, { size: 14, color: PALETTE.text, width: w - pad * 2 - 34 });
      labelT.x = 30;
      labelT.y = 2;
      node.addChild(box, labelT);
      let v = value;
      node.eventMode = "static";
      node.cursor = "pointer";
      node.hitArea = new Rectangle(0, 0, w - pad * 2, Math.max(28, labelT.height + 6));
      setAccessibleLabel(node, `${label}${value ? " · ✓" : ""}`);
      node.on("pointertap", () => {
        v = !v;
        paint(v);
        setAccessibleLabel(node, `${label}${v ? " · ✓" : ""}`);
        this.preferences.set(key, v);
        if (hint) hintNode.text = hint;
      });
      const hintNode = text(hint ?? "", { size: 12, color: PALETTE.textDim, width: w - pad * 2 - 30 });
      node.addChild(hintNode);
      hintNode.x = 30;
      hintNode.y = labelT.y + labelT.height + 2;
      node.height = hintNode.y + hintNode.height;
      return node;
    };
    add(check("motion", t("scene.motion"), this.preferences.motion));
    add(check("symbols", t("scene.symbols"), this.preferences.symbols, t("scene.symbolHint")));

    const notices = this.button(
      "notices",
      t("scene.notices"),
      { style: "secondary", size: 14 },
      () => {
        window.open(new URL("notices.txt", document.baseURI).href, "_blank", "noopener");
      },
    );
    add(notices);
    const reset = this.button(
      "reset-training",
      t("training.resetMarks"),
      { style: "secondary", size: 14 },
      () => {
        this.confirm = {
          text: t("training.confirm"),
          run: () => {
            this.c.resetTraining();
            this.show(t("training.resetDone"));
          },
        };
        void this.render();
      },
    );
    add(reset);
    const practice = text(h("practice"), { size: 13, color: PALETTE.textDim, width: w - pad * 2 });
    add(practice);
    const sheetH = y + 2;
    bg.roundRect(0, 0, w, sheetH, 8).fill({ color: PALETTE.panel, alpha: 0.8 }).stroke({ color: 0x9fbcb6, width: 1, alpha: 0.35 });
    sheet.addChildAt(bg, 0);
    col.add(sheet, 0, 8);
    return { node: col.node, height: col.height() };
  }
}
