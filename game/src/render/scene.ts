/**
 * WebGL presentation layer.
 *
 * All geometry is instanced per asset batch and only the camera window is
 * populated each frame; the visual state never feeds back into rules. DPR is
 * capped at VIEW.maxDpr and ~2.4M pixels, and two low-FPS samples switch the
 * scene to compact mode (lower resolution, no bloom/shadows, fewer effects).
 * `restoreGraphics()` rebuilds transient render targets after context loss.
 */
import * as T from "three";
import { portrait } from "./procedural/portraits";
import type { Temple } from "../data/levels/balance";
import { kits } from "./procedural/temples";
import { styles, worldFor, type World } from "./procedural/themes";
import { masonry, underwaterLight } from "./procedural/material";
import { Bloom } from "./procedural/bloom";
import type { Signal } from "./procedural/signals";
import { GUARDIAN_CONFIG, TILE_SIZE_METERS as U } from "../core/config";
import { ALL_DIRECTIONS, isFloor, neighbor, pointsEqual } from "../core/grid";
import type { GameEngine, GuardianRuntime } from "../core/engine";
import type { Point } from "../core/types";
import { assetGroup, ids, palette as P, type AssetId } from "./assets";
import { playerPosition, position, TempleView, VIEW } from "./view";

const white = 0xffffff;
const facing = { up: Math.PI, down: 0, left: -Math.PI / 2, right: Math.PI / 2 };
export const gemColors = [0x38edcd, 0x6ac7ff, 0xfb66cb];
const tilePoint = (key: string) => {
  const [x, y] = key.split(",").map(Number);
  return { x, y };
};

function stoneTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 600; i++) {
    ctx.fillStyle = i % 2 ? "#29373811" : "#5946370f";
    ctx.fillRect((i * 53) % 128, (i * i * 37 + i * 43) % 127, 1 + (i % 6), 1 + (i % 3));
  }
  ctx.strokeStyle = "#30353544";
  ctx.lineWidth = 3;
  ctx.strokeRect(1, 1, 126, 126);
  ctx.strokeStyle = "#30353522";
  ctx.lineWidth = 1;
  ctx.strokeRect(7, 7, 114, 114);
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  return map;
}

// One transparent batch for soft contact shadows and one additive batch for lights.
function halos(additive: boolean) {
  return new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: additive ? T.AdditiveBlending : T.NormalBlending,
    vertexShader: `varying vec2 st; varying vec3 tint;
      void main(){st=uv; tint=instanceColor; gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}`,
    fragmentShader: `varying vec2 st; varying vec3 tint;
      void main(){float a=max(0.,1.-length(st-.5)*2.);gl_FragColor=vec4(tint,a*a*.88);}`,
  });
}

type Batch = AssetId | "light" | "shadow";
const capacity: Partial<Record<Batch, number>> = {
  vfx_qin_shard: 300,
  prop_qin_coin: 670,
  env_qin_banner: 64,
  env_qin_brazier: 32,
  chr_qin_scarf: 1,
  vfx_ring: 64,
  env_wall: 900,
  env_path: 900,
  env_moss: 320,
  env_pillar: 200,
  env_fire: 120,
  prop_coin: 670,
  shadow: 800,
  light: 480,
  prop_gem: 32,
};

/**
 * Owns the Three.js renderer, instanced batches, theme kits, camera view and
 * quality state. Callers pass the current GameEngine + frame delta to `draw`;
 * the scene reads but never mutates the engine.
 */
export class TempleScene {
  readonly view = new TempleView();
  readonly renderer: T.WebGLRenderer;
  private scene = new T.Scene();
  private batches = {} as Record<Batch, T.InstancedMesh>;
  private dummy = new T.Object3D();
  private tint = new T.Color();
  private texture = stoneTexture();
  private world?: World;
  private kit: (typeof kits)[World] = kits.qin;
  private style = styles.qin;
  private get themed() {
    return !!this.world;
  }
  private bloom?: Bloom;
  private tideTime = { value: 0 };
  still = false;
  private pixelCap = VIEW.maxDpr;
  private compact = false;
  private events: Signal[] = [];
  private slow = 0;
  private turn = 0;
  private stridePhase = 0;
  private walking = 0;
  private sun = new T.DirectionalLight(0xffefd1, 2.06);
  private rim = new T.DirectionalLight(0x73cce1, 1.3);
  private fill = new T.HemisphereLight(0xc2edff, 0x525568, 1.66);
  private frameLight = new T.PointLight(0xffd695, 10, 6);
  private torch = new T.PointLight(0xff8c31, 16, 7);
  private focus = { x: 0, y: 0 };
  private coins: Point[] = [];
  private game?: GameEngine;
  private previousCoins = -1;

  constructor(
    canvas: HTMLCanvasElement,
    private assets: Record<AssetId, T.BufferGeometry>,
  ) {
    this.renderer = new T.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: "high-performance",
    });
    this.scene.background = new T.Color(P.sky);
    this.scene.fog = new T.FogExp2(P.sky, 0.019);
    this.sun.position.set(-6, 12, -5);
    this.rim.position.set(2, 3, 6);
    this.scene.add(this.fill, this.sun, this.rim, this.frameLight, this.torch);
    this.renderer.info.autoReset = false;
    this.createBatches("lab");
    this.batch("shadow", new T.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), halos(false));
    this.batch("light", new T.PlaneGeometry(2, 2).rotateX(-0.94), halos(true));
  }

  private portraits = new Map<AssetId, string>();
  guardianPortrait(temple: Temple, role: GuardianRuntime["id"]) {
    const id = kits[temple][role];
    if (!this.portraits.has(id)) this.portraits.set(id, portrait(this.renderer, this.assets[id]));
    return this.portraits.get(id)!;
  }

  private createBatches(theme: ReturnType<typeof assetGroup>) {
    for (const id of ids) {
      if (assetGroup(id) !== theme) continue;
      const stone = id === "env_wall" || id === "env_path" || id === "env_pillar";
      const glow =
        id === "prop_qin_coin" ||
        id === "vfx_qin_shard" ||
        id === "vfx_qin_beam" ||
        (this.world && id === this.kit.relic) ||
        id === "vfx_ring" ||
        id === "prop_coin" ||
        id === "prop_key";
      const mat = glow
        ? new T.MeshBasicMaterial({ vertexColors: true })
        : new T.MeshLambertMaterial({
            vertexColors: true,
            map: stone ? this.texture : null,
            flatShading: true,
          });
      if (
        theme === "atlantis" &&
        (id === this.kit.wall || id === this.kit.path) &&
        mat instanceof T.MeshLambertMaterial
      )
        underwaterLight(mat, this.tideTime);
      if (id === "vfx_mist") {
        mat.transparent = true;
        mat.opacity = 0.57;
        mat.depthWrite = false;
      }
      if (id.startsWith("grd_") && id !== "grd_idol") {
        mat.userData.stone = { value: 0 };
        // A theme has one batch per guard, so its control state can shade
        // the entire model without adding an overlay mesh.
        mat.onBeforeCompile = (shader) => {
          shader.uniforms.stone = mat.userData.stone;
          shader.fragmentShader =
            "uniform float stone;\n" +
            shader.fragmentShader.replace(
              "#include <color_fragment>",
              `#include <color_fragment>
            float shade=dot(diffuseColor.rgb,vec3(.299,.587,.114));
            diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.68,.77,.82)*(.3+.65*shade),stone);`,
            );
        };
      }
      if (id === "vfx_qin_beam") {
        mat.transparent = true;
        mat.depthWrite = false;
        mat.opacity = 0.28;
        mat.blending = T.AdditiveBlending;
      }
      this.batch(id, this.assets[id], mat);
    }
  }

  private batch(id: Batch, g: T.BufferGeometry, mat: T.Material) {
    const max = id.endsWith("_banner")
      ? 64
      : id.endsWith("_beacon")
        ? 32
        : id === this.kit.path || id === this.kit.wall
          ? 900
          : id === this.kit.column || id === this.kit.cornice
            ? 240
            : id === this.kit.relief || id === this.kit.lamp || id === this.kit.tablet
              ? 100
              : (capacity[id] ?? 24);
    const mesh = new T.InstancedMesh(g, mat, max);
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    mesh.count = 0;
    this.scene.add(mesh);
    this.batches[id] = mesh;
  }

  restoreGraphics() {
    this.bloom?.release();
    this.bloom = undefined;
    this.renderer.info.autoReset = false;
    this.slow = 0;
  }
  resize(w: number, h: number, aspect = w / h, training = false) {
    // Bound render-target memory on large tablets and high-DPI phones.
    this.pixelCap = Math.min(VIEW.maxDpr, Math.sqrt(2_400_000 / (w * h)));
    this.renderer.setPixelRatio(this.dpr());
    this.renderer.setSize(w, h, false);
    this.view.resize(aspect, training);
  }

  private add(
    id: Batch,
    p: Point,
    y = 0,
    color: T.ColorRepresentation = white,
    rotation = 0,
    scale = 1,
    height = scale,
    pitch = 0,
    roll = 0,
  ) {
    const mesh = this.batches[id];
    if (mesh.count >= mesh.instanceMatrix.count) return;
    const d = this.dummy;
    d.position.set(p.x * U, y, p.y * U);
    d.scale.set(scale, height, scale);
    d.rotation.set(pitch, rotation, roll, "YXZ");
    d.updateMatrix();
    mesh.setMatrixAt(mesh.count, d.matrix);
    mesh.setColorAt(mesh.count++, this.tint.set(color));
  }

  private shade(p: Point, r: number) {
    if (!this.compact) this.add("shadow", p, 0.015, 0x020912, 0, r);
  }

  private terrain(g: GameEngine, t: number) {
    const c = this.view.center,
      grid = g.level.grid;
    const side = Math.ceil(5.6 * this.view.camera.aspect) + 2;
    const lo = Math.floor(c.x) - side,
      hi = Math.ceil(c.x) + side;
    let nearest = Infinity;
    this.torch.intensity = 0;
    for (let y = Math.floor(c.y) - 7; y <= Math.ceil(c.y) + 5; y++)
      for (let x = lo; x <= hi; x++) {
        const p = { x, y };
        if (isFloor(grid, p)) {
          if (this.themed)
            this.add(this.kit.path, p, 0, (x + y) % 3 === 0 ? 0xe9ecf7 : 0xffffff, ((x + y) * Math.PI) / 2);
          else
            this.add(
              "env_path",
              p,
              0,
              g.training ? 0xffc68c : (x * 3 + y * 7) % 5 === 0 ? 0xd4d9cf : 0xffffff,
            );
          for (const d of ALL_DIRECTIONS) {
            const n = neighbor(p, d);
            if (!isFloor(grid, n)) this.shade({ x: (x + n.x) / 2, y: (y + n.y) / 2 }, 1.19);
          }
          continue;
        }
        if (g.training && (x < 0 || y < 0 || x >= grid[0].length || y >= grid.length)) {
          this.add(this.kit.wall, p, 0, 0x708297, 0, 1, 0.9);
          continue;
        }
        const hash = Math.abs((x * 431 + y * 433 + x * y * 179) % 101);
        const front = isFloor(grid, { x, y: y + 1 }),
          back = isFloor(grid, { x, y: y - 1 });
        const edge = front || back || isFloor(grid, { x: x + 1, y }) || isFloor(grid, { x: x - 1, y });
        const pillar = edge && ((x % 4 === 0 && y % 4 === 0) || hash < 13);
        const marked = !!g.hiddenWallTile && g.keyHeld && pointsEqual(p, g.hiddenWallTile);
        // Lower the foreground lip so the northern corridor remains readable.
        // Only transforms change. Logical sight always tests the unmodified grid.
        const cover = back
          ? Math.max(0, 1 - Math.max(Math.abs(x - this.focus.x) - 0.45, Math.abs(y - 1 - this.focus.y)) * 1.2)
          : 0;
        let h = back ? 1.34 - 0.82 * cover : pillar ? 2.92 : VIEW.wallHeight;
        if (this.themed) {
          // Cut back the near side of a wall if the camera looks across it at a lane.
          const dx = x - c.x;
          const sideX = x + Math.sign(dx);
          if (isFloor(grid, { x: sideX, y }) || isFloor(grid, { x: sideX, y: y - 1 })) {
            h = Math.min(h, 0.55 + 2.9 / Math.max(1, Math.abs(dx)));
          }
          const column = edge && (hash < 10 || ((front || back) && x % 4 === 1));
          this.add(column ? this.kit.column : this.kit.wall, p, 0, hash < 37 ? 0xe2e9eb : white, 0, 1, h);
          if (this.themed && column && h > 2.5) {
            // Tall pillars carry the theme's beacon; its glow breathes.
            this.add(this.kit.beacon, p, h + 0.02, white, hash, 1, 1 + 0.045 * Math.sin(t * 7 + x));
            this.add("light", p, h + 0.72, this.style.lamp, 0, 0.86 + 0.1 * Math.sin(t * 5 + x));
            if (!this.compact)
              for (let e = 0; e < 2; e++) {
                const rise = (t * 0.5 + e * 0.5 + (hash % 17) / 17) % 1;
                this.add(
                  "vfx_qin_shard",
                  { x: x - 0.12 + e * 0.26 + 0.06 * Math.sin(t * 2 + e), y: y + 0.05 + rise * 0.2 },
                  h + 1.02 + rise * 0.85,
                  e ? (this.world === "qin" ? 0xffd36b : 0xffffff) : this.style.lamp,
                  t + e,
                  0.3 * (1 - rise),
                );
              }
          }
          if (
            !g.training &&
            !edge &&
            !marked &&
            (x + 1) % 4 === 0 &&
            (y + 1) % 4 === 0 &&
            x > 0 &&
            y > 0 &&
            x < grid.length &&
            y < grid.length
          ) {
            this.add(this.kit.relief, p, h, white, 0, 1.06);
          }
          if (marked) {
            this.add(
              this.kit.seal,
              p,
              h * (column ? 1.24 : 1.04) + 0.024,
              white,
              0,
              0.93 + 0.045 * Math.sin(3 * t),
            );
            this.add("light", p, h + 0.45, this.style.glow, 0, 1.42);
          } else if (front && !back && h > 2.16) {
            this.add(this.kit.cornice, { x, y: y + 0.34 }, h + 0.02);
            if (x % 4 === 2 || hash % 7 === 1) {
              const lamp = { x, y: y + 0.61 };
              const ly = h - 0.98;
              this.add(this.kit.lamp, lamp, ly, white, 0, 0.94, 0.94, 0, Math.sin(2 * t + x) * 0.056);
              this.add("light", lamp, ly + 0.22, this.style.lamp, 0, 1.27 + 0.09 * Math.sin(t * 5 + x));
              const dist = Math.hypot(c.x - x, c.y - y);
              if (dist < nearest) {
                nearest = dist;
                this.torch.position.set(x * U, ly + 0.33, y * U + 1.84);
                this.torch.intensity = 27 + Math.sin(t * 6) * 2;
              }
            } else if (hash % 4 === 1)
              this.add(
                this.kit.banner,
                { x, y: y + 0.615 },
                h - 0.02,
                white,
                0,
                1,
                1,
                0,
                Math.sin(2 * t + x) * 0.035,
              );
            else if (hash % 4 === 1)
              this.add(this.kit.tablet, { x, y: y + 0.51 }, h * 0.47, white, 0, 0.98, 0.98, 0, 0.09);
          }
          continue;
        }
        const tint = marked
          ? 0xffc45b
          : g.training
            ? 0xffc087
            : hash < 30
              ? 0xb0bcb6
              : hash < 60
                ? 0xd8dfde
                : white;
        this.add(pillar ? "env_pillar" : "env_wall", p, 0, tint, 0, 1, h);
        if (marked) {
          this.add("prop_gem", p, h + 0.2, P.gold);
          this.add("light", p, h + 1, 0xffbc36, 0, 1.8);
        } else if (hash % 6 === 0 && cover === 0) {
          this.add("env_moss", { x: x - 0.2, y: y + 0.2 }, h * 1.03, white, hash, 0.8 + hash / 220);
        }
        if (front && hash % 3 === 0 && !marked) {
          const flame = { x, y: y + 0.64 };
          this.add("env_fire", flame, h * 0.3, white, 0, 0.75, 0.78 + Math.sin(t * 7 + x) * 0.05);
          this.add("light", { x, y: y + 0.68 }, h * 0.3 + 1, 0xff871a, 0, 1.15 + Math.sin(t * 8 + x) * 0.12);
          const dist = Math.hypot(c.x - x, c.y - y);
          if (dist < nearest) {
            nearest = dist;
            this.torch.position.set(x * U, h * 0.49 + 1, y * U + 1.4);
            this.torch.intensity = 18 + Math.sin(t * 9) * 2;
          }
        }
      }
  }

  draw(g: GameEngine, dt: number) {
    const t = this.still ? 0 : g.elapsedSeconds,
      hero = playerPosition(g);
    if (this.game !== g) {
      this.changeSet(worldFor(g.level.theme));
      this.events = [];
      this.turn = facing[g.player.lastDir];
      this.stridePhase = this.walking = 0;
    } else if (g.player.moveDir) {
      const travelled = Math.hypot(hero.x - this.focus.x, hero.y - this.focus.y);
      if (travelled < 1) this.stridePhase += travelled * 2 * Math.PI;
    }
    this.walking += (Number(!!g.player.moveDir) - this.walking) * -Math.expm1(-dt * 22);
    if (this.world === "atlantis" && !this.compact) this.tideTime.value = t;
    this.view.follow(hero, dt, this.game !== g, this.focus);
    this.focus = hero;
    if (this.game !== g || this.previousCoins !== g.coins.size) {
      this.coins = Array.from(g.coins, tilePoint);
      this.previousCoins = g.coins.size;
    }
    this.game = g;
    for (const m of Object.values(this.batches)) m.count = 0;
    this.terrain(g, t);
    this.frameLight.position.set(hero.x * U, this.world === "qin" ? 2.55 : 3, hero.y * U + 0.5);
    const bob = Math.sin(t * 3) * 0.09;
    for (const coin of this.coins) {
      if (Math.abs(coin.y - hero.y) > 7 || Math.abs(coin.x - hero.x) > 6 * this.view.camera.aspect + 2)
        continue;
      this.shade(coin, 0.38);
      this.add(this.themed ? "prop_qin_coin" : "prop_coin", coin, bob, white, 0.5 * Math.sin(t * 2 + coin.x));
      if (!this.compact) this.add("light", coin, 0.52, this.themed ? 0x6b4102 : 0x8f5b06, 0, 0.72);
    }
    for (const [key, grade] of g.gems) {
      const p = tilePoint(key);
      this.add(this.themed ? "prop_qin_gem" : "prop_gem", p, bob, gemColors[grade], t, 1 + grade * 0.18);
      this.add("light", p, 0.91, gemColors[grade], 0, 1.32);
      if (this.themed) {
        this.add("vfx_qin_shard", p, 1.18 + bob + grade * 0.15, 0xe6ffff, t, 0.62);
        for (let i = 0; i < grade; i++)
          this.add("vfx_ring", p, 0.08 + i * 0.16, gemColors[grade], 0, 0.39 + i * 0.1);
      }
      this.shade(p, 0.91);
    }
    for (const [key, stand] of g.itemStands) {
      const p = tilePoint(key);
      if (this.themed) {
        this.add(this.kit.stand, p);
        const id = stand.type === "lightFoot" ? "light_foot" : stand.type;
        this.add(`prop_qin_${id}`, p, 1.08 + bob, white, 0.41 * Math.sin(t * 2), 1, 1, -0.46);
        this.add(
          "vfx_ring",
          p,
          0.46,
          [0xc79664, 0xeae6c8, 0x6dbfff, 0xb48bff, 0xffbd32][stand.grade],
          0,
          0.5,
        );
      } else this.add("prop_stand", p, 0, white, t * 0.7);
      this.add("light", p, 0.72, stand.reward ? P.gold : 0x37ffd3, 0, this.themed ? 0.66 : 1.05);
      if (stand.reward) this.add("vfx_ring", p, 0.06, P.gold, 0, 1.1 + Math.sin(t * 4) * 0.08);
    }
    if (g.keyTile) {
      this.add("prop_key", g.keyTile, bob, white, 0.48 * Math.sin(t));
      this.add("light", g.keyTile, 0.96, P.gold, 0, 1.38);
    }
    for (const trap of g.traps) this.add("prop_trap", trap.tile);
    for (const smoke of g.smokes) this.add("vfx_mist", smoke.tile, bob, 0xbfcad4, t * 0.45);
    for (const p of g.level.exitGates) {
      const open = g.exitGate && pointsEqual(p, g.exitGate);
      this.add(
        this.themed ? this.kit.gate : "prop_gate",
        p,
        0,
        open ? white : 0x828688,
        p.x === 0 || p.x === g.level.grid[0].length - 1 ? Math.PI / 2 : 0,
      );
      if (open) {
        if (this.themed)
          this.add("vfx_qin_beam", p, 0, this.world === "qin" ? 0xffce58 : this.style.glow, t, 0.82 + bob, 1);
        this.add("light", p, 1.38, 0x58ffbd, 0, 2.28);
        this.add("vfx_ring", p, 0.08, P.jade, 0, 0.85 + bob);
      }
    }
    for (const guard of g.guardians) this.guard(guard, t, g.training);
    this.shade(hero, 1.19);
    if (this.themed) {
      this.explorer(g, hero, dt);
      this.effects(g);
    } else
      this.add(
        "chr_explorer",
        hero,
        this.still ? 0 : this.walking * Math.sin(this.stridePhase) ** 2 * 0.02,
        g.player.invulnerableUntil > g.elapsedSeconds && (this.still || Math.sin(t * 26) > 0)
          ? 0x64dbff
          : white,
        facing[g.player.moveDir ?? g.player.lastDir],
      );
    this.add("vfx_ring", hero, 0.04, 0xffdf88, 0, 0.82);
    if (g.playerNoiseRadius > 0) {
      const color = g.elapsedSeconds < g.player.lightFootUntil ? 0x66ffc5 : 0x90e0da;
      this.add("vfx_ring", hero, 0.052, color, 0, g.playerNoiseRadius * U);
    }
    if (g.player.actionLockUntil > g.elapsedSeconds)
      this.add("vfx_ring", hero, 0.1, P.gold, 0, 2.5 - (g.player.actionLockUntil - g.elapsedSeconds) * 5);
    for (const m of Object.values(this.batches)) {
      m.visible = m.count > 0;
      if (!m.visible) continue;
      m.instanceMatrix.clearUpdateRanges();
      m.instanceMatrix.addUpdateRange(0, m.count * 16);
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) {
        m.instanceColor.clearUpdateRanges();
        m.instanceColor.addUpdateRange(0, m.count * 3);
        m.instanceColor.needsUpdate = true;
      }
    }
    this.renderer.info.reset();
    if (this.themed && !this.compact)
      (this.bloom ??= new Bloom()).draw(this.renderer, this.scene, this.view.camera);
    else this.renderer.render(this.scene, this.view.camera);
  }

  private dpr() {
    const base = Math.min(window.devicePixelRatio || 1, this.pixelCap);
    return this.compact ? Math.min(1, base * 0.8) : base;
  }

  samplePerformance(fps: number) {
    if (this.compact) return;
    this.slow = fps < 35 ? this.slow + 1 : 0;
    if (this.slow < 2) return;
    this.compact = true;
    this.bloom?.release();
    this.renderer.setPixelRatio(this.dpr());
  }

  private changeSet(world?: World) {
    if (this.world === world) return;
    this.world = world;
    this.renderer.setPixelRatio(this.dpr());
    if (world) {
      this.kit = kits[world];
      this.style = styles[world];
      if (!this.batches.chr_qin_body) this.createBatches("common");
      if (!this.batches[this.kit.path]) this.createBatches(world);
      for (const id of [this.kit.wall, this.kit.path]) {
        const mat = this.batches[id].material as T.MeshLambertMaterial;
        mat.map ??= masonry(id === this.kit.path, world);
      }
    } else this.bloom?.release();
    const palette = this.style;
    const qin = world === "qin";
    this.sun.color.setHex(world ? (qin ? 0xffe0a8 : palette.sunlight) : 0xffefd1);
    this.sun.intensity = world ? (qin ? 1.62 : 1.48) : 2.06;
    this.fill.color.setHex(qin ? 0xffe9cc : 0xc2edff);
    this.fill.groundColor.setHex(qin ? 0x1c2831 : 0x525568);
    this.fill.intensity = world ? (qin ? 1.32 : 1.22) : 1.66;
    this.rim.color.setHex(world ? (qin ? 0x86b9e4 : palette.rim) : 0x73cce1);
    this.rim.intensity = world ? (qin ? 0.98 : 0.86) : 1.3;
    this.frameLight.color.setHex(qin ? 0xffd08a : 0xffd695);
    this.frameLight.intensity = world ? (qin ? 7.2 : 6.5) : 10;
    this.torch.color.setHex(world && world !== "qin" ? palette.lamp : 0xff8c31);
    this.slow = 0;
    this.scene.fog = new T.FogExp2(
      world ? palette.haze : P.sky,
      world === "atlantis" ? 0.021 : qin ? 0.0135 : world ? 0.015 : 0.019,
    );
  }

  signal(e: Signal) {
    if (this.themed) this.events.push(e);
  }

  private explorer(g: GameEngine, hero: Point, dt: number) {
    const t = g.elapsedSeconds;
    const target = facing[g.player.moveDir ?? g.player.lastDir];
    const turn = target - this.turn;
    this.turn += Math.atan2(Math.sin(turn), Math.cos(turn)) * Math.min(1, dt * 21);
    const walk = this.walking * Math.sin(this.stridePhase);
    const grace = g.player.invulnerableUntil > t;
    const color = grace && (this.still || Math.sin(t * 26) > 0) ? 0x80dfff : white;
    const saved = this.events.find((e) => e.cue === "doll" && t - e.time < 0.48);
    const impact = saved && !this.still ? Math.sin((Math.PI * (t - saved.time)) / 0.48) : 0;
    // Let the limbs carry the stride. Keep the head steady through footfalls.
    const breath = this.still ? 0 : Math.sin(t * 2.2) * 0.012 * (1 - this.walking);
    const y = 0.024 + (this.still ? 0 : 0.02 * walk * walk) + impact * 0.31 + breath;
    const hammer = Math.max(0, (g.player.actionLockUntil - t) / 0.35);
    const cast = this.events.some((e) => e.cue === "cast" && t - e.time < 0.4);
    const victory = g.status === "cleared";
    this.add(
      "chr_qin_body",
      hero,
      y,
      color,
      this.turn,
      1,
      1,
      this.walking * 0.055,
      impact * 0.28,
    );
    // The scarf is its own batch so it can trail behind the stride instead of
    // being baked into the torso. Reduced-motion keeps it still.
    const scarfSway = this.still ? 0 : Math.sin(t * 2.2) * 0.055 + walk * 0.12;
    this.add("chr_qin_scarf", hero, y + 1.33, color, this.turn, 1, 1, 0, scarfSway);
    for (const s of [-1, 1]) {
      const joint = (d: number) => ({
        x: hero.x + (s * d * Math.cos(this.turn)) / U,
        y: hero.y - (s * d * Math.sin(this.turn)) / U,
      });
      this.add("chr_qin_boot", joint(0.181), y + 0.46, color, this.turn, 1, 1, walk * s * 0.66);
      const arm = joint(0.47);
      const swing = hammer && s === 1 ? -0.35 - hammer * 2.48 : cast || victory ? -2.25 : -walk * s * 0.63;
      this.add("chr_qin_sleeve", arm, y + 0.964, color, this.turn, 1, 1, swing, s * 0.19);
      if (s === 1 && hammer)
        this.add("prop_qin_hammer", arm, y + 0.964, color, this.turn, 1, 1, swing, s * 0.19);
    }
  }

  private effects(g: GameEngine) {
    const t = g.elapsedSeconds;
    this.events = this.events.filter((e) => t - e.time < 1.25);
    // Hammer arc: three shards sweep across the front of the explorer while
    // the hammer is locked, plus a warm ring on the floor.
    const hammer = g.player.actionLockUntil - t;
    if (!this.still && hammer > 0 && g.status === "playing") {
      const phase = 1 - hammer / 0.35;
      const ang = facing[g.player.lastDir];
      const fx = Math.sin(ang),
        fy = Math.cos(ang);
      this.add("vfx_ring", this.focus, 0.09, 0xffd27a, 0, 0.5 + phase * 0.95);
      for (let i = 0; i < 3; i++) {
        const spread = (i - 1) * 0.5 + (phase - 0.5) * 0.7;
        const cs = Math.cos(spread),
          sn = Math.sin(spread);
        const dx = fx * cs - fy * sn,
          dy = fx * sn + fy * cs;
        const r = 0.56 + 0.12 * phase;
        this.add(
          "vfx_qin_shard",
          { x: this.focus.x + dx * r, y: this.focus.y + dy * r },
          0.98 + phase * 0.12,
          0xffe6a0,
          ang + spread * 2.4,
          0.5 + 0.22 * phase,
        );
      }
    }
    for (const e of this.events) {
      const age = t - e.time;
      if (e.cue === "relic") {
        this.add(
          this.kit.relic,
          this.focus,
          this.still ? 2.65 : 2.42 + age,
          white,
          this.still ? 0 : Math.sin(age * 4) * 0.28,
          1.32,
        );
        this.add("light", this.focus, 2.2 + age, this.style.glow, 0, 1.7);
      }
      if (
        !this.still &&
        age <= 0.62 &&
        (e.cue === "coin" || e.cue === "gem" || e.cue === "supply" || e.cue === "key")
      ) {
        this.add(
          "vfx_ring",
          e.at,
          0.07 + age * 0.22,
          e.cue === "gem" ? 0x8affe0 : 0xffd36b,
          0,
          0.2 + age * 1.15,
        );
      }
      if (this.still || age > 0.62) continue;
      const large = e.cue === "break" || e.cue === "revive" || e.cue === "doll" || e.cue === "relic";
      const color =
        e.cue === "alert"
          ? 0xff351b
          : large || e.cue === "gem" || this.world !== "qin"
            ? this.style.glow
            : 0xffcd77;
      const count = this.compact ? 3 : large ? 15 : 6;
      for (let i = 0; i < count; i++) {
        const a = i * 2.4,
          r = age * (large ? 1.1 : 0.54);
        const p = { x: e.at.x + Math.cos(a) * r, y: e.at.y + Math.sin(a) * r };
        this.add(
          "vfx_qin_shard",
          p,
          0.62 + age * (4 + (i % 3) - 6 * age),
          color,
          a + t * 6,
          (large ? 1.32 : 0.76) * (1 - age / 0.62),
        );
      }
    }
    if (!this.compact && !this.still) {
      const motes = this.world === "qin" ? 68 : 52;
      for (let i = 0; i < motes; i++) {
        const x = ((i * 17.3) % 18) - 9,
          y = ((i * 7.77) % 12) - 6;
        this.add(
          "vfx_qin_shard",
          {
            x:
              Math.floor((this.focus.x - x) / 18 + 0.5) * 18 +
              x +
              (this.world === "egypt" ? 0.78 : 0.11) * Math.sin(i + t),
            y: Math.floor((this.focus.y - y) / 12 + 0.5) * 12 + y,
          },
          (i * 1.43 + t * (this.world === "atlantis" ? 0.88 : 0.36)) % 4.6,
          this.world === "qin" ? (i % 5 === 0 ? 0xfff0c2 : 0xffc85c) : this.style.glow,
          0,
          (this.world === "qin" ? 0.108 : 0.119) + 0.068 * Math.sin(i + t * 2),
        );
      }
    }
  }

  private guard(g: GuardianRuntime, t: number, training: boolean) {
    const p = position(g),
      color = GUARDIAN_CONFIG[g.id].color;
    this.add(this.themed ? this.kit.altar : "prop_altar", g.home, 0, color);
    if (this.themed && g.condition === "respawn") {
      this.add("vfx_qin_shard", g.home, 0.44 + 0.12 * Math.cos(5 * t), color, t, 1.55, 2.6);
      this.add("light", g.home, 0.5, color, 0, 1.1);
    }
    if (g.condition === "respawn") return;
    this.shade(p, 1.3);
    const tint =
      g.condition === "petrify" ? 0xada9a1 : g.condition === "phase" ? 0x8ae7fb : training ? 0xdeb78c : color;
    if (this.themed) {
      const shapes = this.kit;
      const freeze = g.condition === "petrify",
        dazed = g.condition === "chaos",
        pale = g.condition === "phase";
      const mat = this.batches[shapes[g.id]].material as T.MeshLambertMaterial;
      if (mat.userData.stone) mat.userData.stone.value = Number(freeze);
      if (mat.transparent !== pale) {
        mat.transparent = pale;
        mat.depthWrite = !pale;
        mat.needsUpdate = true;
      }
      mat.opacity = pale ? 0.38 : 1;
      const alert = g.behavior === "alert" && g.condition === "normal";
      const stride = g.moveDir ? Math.sin(t * (g.behavior === "patrol" ? 9 : 14)) : 0;
      const lift = freeze
        ? 0
        : alert
          ? 0.23
          : g.id === "blue" || g.id === "pink"
            ? 0.22 + Math.sin(4 * t) * 0.13
            : Math.abs(stride) * 0.09;
      const angle = facing[g.moveDir ?? g.lastDir ?? "down"];
      this.add(
        shapes[g.id],
        p,
        lift,
        freeze ? 0x878a98 : pale ? 0x77f6ff : white,
        dazed ? t * 4 : angle,
        pale ? 0.66 : 1,
        alert ? 1.12 : 1,
        0,
        freeze ? 0 : dazed ? 0.25 * Math.sin(t * 8) : stride * 0.08,
      );
      if (dazed || pale || freeze)
        this.add("light", p, 1.17, dazed ? 0xffbb29 : pale ? 0x52ecff : 0x94adc2, 0, 1.27);
      if (dazed)
        for (let i = 0; i < 3; i++) {
          const a = t * 3 + i * 2.094;
          this.add(
            "vfx_qin_shard",
            { x: p.x + 0.34 * Math.cos(a), y: p.y + 0.34 * Math.sin(a) },
            2.04,
            0xffe9ab,
            t,
          );
        }
      if (g.condition === "normal") this.add("vfx_ring", p, 0.052, color, 0, 0.72);
      if (g.condition === "trap") this.add("prop_trap", p, 0, 0xffac6a, t, 0.92, 1.37);
    } else
      this.add("grd_idol", p, 0.09 * Math.sin(t * 4) + 0.13, tint, facing[g.moveDir ?? g.lastDir ?? "down"]);
    if (g.condition !== "normal") this.add("vfx_ring", p, 0.06, tint, 0, 0.94);
  }
}
