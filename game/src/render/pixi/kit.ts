/**
 * Shared PixiJS UI kit for Relic Vigil.
 *
 * The look follows the game's existing visual language: deep teal glass,
 * warm gold headings, aqua highlights and the TempleSerif display face.
 * All text stays real Text/TextStyle content (so i18n and CJK fonts keep
 * working) and every icon is rasterised from the existing inline SVG set.
 */
import { Container, Graphics, Rectangle, Sprite, Text, Texture, type FederatedPointerEvent } from "pixi.js";

export const PALETTE = {
  ink: 0x041218,
  panel: 0x10262e,
  panelDark: 0x0a1c23,
  gold: 0xffd58b,
  goldBright: 0xffeab1,
  cream: 0xfff3d3,
  text: 0xbcd1cc,
  textDim: 0x8aa6a1,
  aqua: 0x7affdf,
  good: 0x74f8cf,
  bad: 0xff957c,
  buttonInk: 0x2b2116,
} as const;

export const BODY_FONT = ["system-ui", "Microsoft YaHei", "PingFang SC", "sans-serif"];
export const TITLE_FONT = ["TempleSerif", "Georgia", "Songti SC", "serif"];

export const hex = (color: number) => "#" + color.toString(16).padStart(6, "0");

/**
 * Expose a Pixi container through Pixi's accessibility layer as a real button.
 * Pointer events stay on the canvas (holds/drags remain unchanged); keyboard and
 * screen-reader users get a focusable native button with an accessible name.
 */
export function setAccessibleLabel(node: Container, label: string) {
  if (node.accessible && node.accessibleTitle === label && node.accessibleHint === label) return;
  node.accessible = true;
  node.accessibleType = "button";
  node.accessiblePointerEvents = "none";
  node.accessibleTitle = label;
  node.accessibleHint = label;
  const div = (node as unknown as { _accessibleDiv?: HTMLElement | null })._accessibleDiv;
  if (div) {
    div.title = label;
    div.setAttribute("aria-label", label);
  }
}

export function mix(a: number, b: number, t: number) {
  const ar = (a >> 16) & 255,
    ag = (a >> 8) & 255,
    ab = a & 255;
  const br = (b >> 16) & 255,
    bg = (b >> 8) & 255,
    bb = b & 255;
  return (
    (Math.round(ar + (br - ar) * t) << 16) |
    (Math.round(ag + (bg - ag) * t) << 8) |
    Math.round(ab + (bb - ab) * t)
  );
}

export type TextOpts = {
  size?: number;
  color?: number;
  title?: boolean;
  bold?: boolean;
  width?: number;
  align?: "left" | "center" | "right";
  lineHeight?: number;
  alpha?: number;
};
export function text(content: string, opts: TextOpts = {}): Text {
  const size = opts.size ?? 14;
  const node = new Text({
    text: content,
    style: {
      fontFamily: opts.title ? TITLE_FONT : BODY_FONT,
      fontSize: size,
      fontWeight: opts.title || opts.bold ? "700" : "400",
      fill: opts.color ?? PALETTE.text,
      align: opts.align ?? "left",
      wordWrap: !!opts.width,
      wordWrapWidth: opts.width,
      breakWords: true,
      lineHeight: opts.lineHeight ?? Math.round(size * 1.48),
      ...(opts.alpha === undefined ? {} : { fill: { color: opts.color ?? PALETTE.text, alpha: opts.alpha } }),
    },
  });
  node.resolution = 2;
  return node;
}

export function panel(w: number, h: number, opts: { fill?: number; alpha?: number; border?: number; radius?: number } = {}) {
  const g = new Graphics();
  g.roundRect(0, 0, w, h, opts.radius ?? 8).fill({ color: opts.fill ?? PALETTE.panel, alpha: opts.alpha ?? 0.86 });
  if (opts.border !== undefined)
    g.roundRect(0, 0, w, h, opts.radius ?? 8).stroke({ color: opts.border, width: 1, alpha: 0.55 });
  return g;
}

export type ButtonStyle = "primary" | "secondary" | "tab" | "danger" | "ghost";
export type ButtonOpts = {
  style?: ButtonStyle;
  width?: number;
  height?: number;
  size?: number;
  active?: boolean;
  disabled?: boolean;
  wrap?: boolean;
  align?: "left" | "center";
};
export type UIButton = Container & { setDisabled?: (value: boolean) => void; setActive?: (value: boolean) => void };

/** Click guard: ignore the tap that ends a drag-scroll gesture. */
let lastDragAt = 0;
export function markDrag() {
  lastDragAt = performance.now();
}
export function dragJustHappened() {
  return performance.now() - lastDragAt < 180;
}

export function button(
  label: string,
  opts: ButtonOpts,
  onClick: () => void,
  icons?: { leading?: Sprite; trailing?: Sprite },
): UIButton {
  const style = opts.style ?? "secondary";
  const padX = style === "tab" ? 8 : opts.width && opts.width < 180 ? 10 : 16;
  const padY = style === "tab" ? 10 : opts.height && opts.height < 36 ? 5 : 9;
  const size = opts.size ?? (style === "primary" ? 17 : 14);
  const color =
    style === "primary" ? PALETTE.buttonInk : style === "danger" ? 0xffd2c4 : style === "tab" ? PALETTE.text : PALETTE.gold;
  const wrapWidth = opts.width ? Math.max(20, opts.width - padX * 2 - (icons?.leading ? (icons.leading.width || 16) + 8 : 0)) : undefined;
  const labelNode = text(label, {
    size,
    color,
    bold: style === "primary" || style === "tab",
    width: opts.wrap || wrapWidth ? wrapWidth : undefined,
    align: opts.align === "left" || (opts.width && label.length > 24 && style !== "primary") ? "left" : "center",
    lineHeight: Math.round(size * 1.38),
  });
  const iconW = icons?.leading ? (icons.leading.width || 16) + 8 : 0;
  const contentW = Math.max(labelNode.width, iconW + (icons?.leading ? labelNode.width : 0));
  const w = Math.max(opts.width ?? 0, contentW + padX * 2, 44);
  const h = Math.max(opts.height ?? 0, labelNode.height + padY * 2, style === "tab" ? 36 : 40);
  const root = new Container() as UIButton;
  root.eventMode = "static";
  root.cursor = opts.disabled ? "default" : "pointer";
  root.hitArea = new Rectangle(0, 0, w, h);
  // Pixi's AccessibilitySystem mirrors this container as a real <button>.
  // Pointer events stay on the canvas so sliders, holds and drags are unchanged.
  setAccessibleLabel(root, label);
  const bg = new Graphics();
  root.addChild(bg);
  const draw = (state: "idle" | "hover" | "active" | "disabled") => {
    bg.clear();
    if (style === "tab") {
      if (state === "active" || state === "hover")
        bg.rect(0, h - 2, w, 2).fill({ color: PALETTE.gold, alpha: state === "active" ? 0.95 : 0.5 });
      return;
    }
    if (style === "ghost") {
      if (state === "hover") bg.roundRect(0, 0, w, h, 6).fill({ color: PALETTE.gold, alpha: 0.08 });
      return;
    }
    const fill =
      state === "disabled"
        ? style === "primary"
          ? 0x7a6f5b
          : PALETTE.panelDark
        : style === "primary"
          ? state === "hover" || state === "active"
            ? 0xfff0c4
            : PALETTE.gold
          : state === "hover" || state === "active"
            ? 0x17343d
            : PALETTE.panel;
    bg.roundRect(0, 0, w, h, 6).fill({ color: fill, alpha: style === "primary" ? 1 : 0.92 });
    bg.roundRect(0, 0, w, h, 6).stroke({
      color: style === "primary" ? 0xfff0c4 : state === "hover" || state === "active" ? PALETTE.gold : 0x9fbcb6,
      width: 1,
      alpha: style === "primary" ? 0.55 : state === "hover" || state === "active" ? 0.8 : 0.42,
    });
  };
  draw(opts.disabled ? "disabled" : opts.active ? "active" : "idle");
  const labelX = iconW ? padX + iconW : padX;
  const availTextW = w - padX * 2 - iconW;
  let tx = labelX;
  if (opts.align === "center" || (!opts.align && !opts.wrap && labelNode.width < availTextW)) {
    tx = (w - labelNode.width) / 2;
    if (icons?.leading) tx = Math.max(padX, (w - (iconW + labelNode.width)) / 2 + iconW);
  }
  if (icons?.leading) {
    icons.leading.x = tx - iconW;
    icons.leading.y = (h - (icons.leading.height || 16)) / 2;
    root.addChild(icons.leading);
  }
  labelNode.x = tx;
  labelNode.y = (h - labelNode.height) / 2;
  root.addChild(labelNode);
  let disabled = !!opts.disabled;
  let active = !!opts.active;
  const redraw = () => draw(disabled ? "disabled" : active ? "active" : "idle");
  root.setDisabled = (v: boolean) => {
    disabled = v;
    root.cursor = v ? "default" : "pointer";
    redraw();
  };
  root.setActive = (v: boolean) => {
    active = v;
    redraw();
  };
  root.on("pointerover", () => {
    if (!disabled) draw(active ? "active" : "hover");
  });
  root.on("pointerout", () => redraw());
  root.on("pointerdown", () => {
    if (!disabled) draw(active ? "active" : "active");
  });
  root.on("pointerup", () => redraw());
  root.on("pointerupoutside", () => redraw());
  root.on("pointertap", () => {
    if (disabled || dragJustHappened()) return;
    onClick();
  });
  (root as unknown as { _label?: Text })._label = labelNode;
  return root;
}

/* ------------------------------------------------------------------ */
/* SVG / image textures                                               */
/* ------------------------------------------------------------------ */

const textureCache = new Map<string, Texture>();

function svgSize(svg: string) {
  const m = svg.match(/viewBox=["']\s*[-\d.]+\s+[-\d.]+\s+([\d.]+)\s+([\d.]+)\s*["']/);
  return m ? { w: Number(m[1]), h: Number(m[2]) } : { w: 24, h: 24 };
}

export async function svgTexture(
  svg: string,
  opts: { width: number; height?: number; color?: number } = { width: 24 },
): Promise<Texture> {
  const size = svgSize(svg);
  const width = opts.width;
  const height = opts.height ?? Math.round((width * size.h) / size.w);
  const key = `svg:${width}x${height}:${opts.color ?? ""}:${svg}`;
  const cached = textureCache.get(key);
  if (cached) return cached;
  let colored = opts.color === undefined ? svg : svg.replaceAll("currentColor", hex(opts.color));
  if (!colored.includes("xmlns=")) colored = colored.replace("<svg", '<svg xmlns="http://www.w3.org/2000/svg"');
  const img = new Image();
  const loaded = new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error("svg texture failed"));
  });
  img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(colored);
  await loaded;
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width * 2));
  canvas.height = Math.max(1, Math.round(height * 2));
  canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
  const texture = Texture.from(canvas);
  textureCache.set(key, texture);
  return texture;
}

export async function imageTexture(url: string): Promise<Texture> {
  const key = "img:" + url;
  const cached = textureCache.get(key);
  if (cached) return cached;
  const img = new Image();
  const loaded = new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error("image texture failed"));
  });
  img.src = url;
  await loaded;
  const canvas = document.createElement("canvas");
  canvas.width = img.naturalWidth || 64;
  canvas.height = img.naturalHeight || 64;
  canvas.getContext("2d")!.drawImage(img, 0, 0);
  const texture = Texture.from(canvas);
  textureCache.set(key, texture);
  return texture;
}

export function sprite(tex: Texture, width?: number, height?: number): Sprite {
  const s = new Sprite(tex);
  s.width = width ?? tex.width / 2;
  s.height = height ?? tex.height / 2;
  return s;
}

/* ------------------------------------------------------------------ */
/* Scrollable view                                                     */
/* ------------------------------------------------------------------ */

/** Vertical scroll view with a mask. Wheel is wired by the owner. */
export class ScrollView extends Container {
  readonly content = new Container();
  private maskShape = new Graphics();
  private thumb = new Graphics();
  private scrollY = 0;
  private maxScroll = 0;
  private dragging = false;
  private startPointerY = 0;
  private startScrollY = 0;
  private moved = 0;
  constructor(
    readonly viewWidth: number,
    readonly viewHeight: number,
  ) {
    super();
    this.eventMode = "static";
    this.hitArea = new Rectangle(0, 0, viewWidth, viewHeight);
    this.maskShape.rect(0, 0, viewWidth, viewHeight).fill(0xffffff);
    this.addChild(this.content, this.maskShape, this.thumb);
    this.content.mask = this.maskShape;
    this.thumb.eventMode = "none";
    this.on("pointerdown", (e: FederatedPointerEvent) => {
      if (e.target !== this) return;
      this.dragging = true;
      this.moved = 0;
      this.startPointerY = e.global.y;
      this.startScrollY = this.scrollY;
    });
    this.on("pointermove", (e: FederatedPointerEvent) => {
      if (!this.dragging) return;
      const dy = e.global.y - this.startPointerY;
      this.moved = Math.max(this.moved, Math.abs(dy));
      if (this.moved > 5) markDrag();
      this.setScroll(this.startScrollY + dy);
    });
    const release = () => {
      this.dragging = false;
    };
    this.on("pointerup", release);
    this.on("pointerupoutside", release);
  }
  setContent(content: Container, height: number) {
    this.content.removeChildren().forEach((c) => c.destroy({ children: true }));
    this.content.addChild(content);
    this.maxScroll = Math.max(0, height - this.viewHeight);
    this.setScroll(this.scrollY);
  }
  setScroll(value: number) {
    this.scrollY = Math.max(0, Math.min(this.maxScroll, value));
    this.content.y = -this.scrollY;
    this.drawThumb();
  }
  scrollBy(dy: number) {
    this.setScroll(this.scrollY + dy);
  }
  get scrollable() {
    return this.maxScroll > 0;
  }
  private drawThumb() {
    this.thumb.clear();
    if (this.maxScroll <= 0) return;
    const trackH = this.viewHeight - 8;
    const h = Math.max(28, (this.viewHeight / (this.viewHeight + this.maxScroll)) * trackH);
    const y = 4 + (this.scrollY / this.maxScroll) * (trackH - h);
    this.thumb.roundRect(this.viewWidth - 5, y, 3, h, 1.5).fill({ color: PALETTE.gold, alpha: 0.55 });
  }
}

/** Keeps text readable in a narrow column; returns the height used. */
export function fitLabelWidth(width: number, min = 80) {
  return Math.max(min, width);
}
