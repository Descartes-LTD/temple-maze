import * as T from "three";
import { box, drum, gem, model, pair, part as p, ring } from "./geometry";
import type { World } from "./themes";

const gold = 0xffc250,
  ivory = 0xfff1b2,
  brass = 0xa55623,
  jade = 0x3ef2bd,
  navy = 0x152864;
const disc = (r: number, h: number) => drum(r, h, r, 16).rotateX(Math.PI / 2);
const jewel = (r: number) => new T.IcosahedronGeometry(r, 1);
const rays = (n: number, make: (i: number) => T.BufferGeometry) =>
  Array.from({ length: n }, (_, i) => make(i).rotateZ((i * 2 * Math.PI) / n));

// Model each piece facing forward, then tilt its decorated face toward the camera.
export function relicModel(id: World) {
  switch (id) {
    case "qin":
      return model(
        p(ring(0.405, 0.155, 20), jade),
        p(ring(0.565, 0.032, 20), gold),
        p(ring(0.26, 0.029, 16), ivory),
        ...rays(8, (i) => p(gem(0.074).scale(1, 1.4, 0.6), i % 2 ? 0x087d6e : gold, 0.41, 0, 0.154)),
        p(gem(0.155).scale(1, 1.15, 0.64), ivory),
        p(ring(0.101, 0.04), gold, 0.626),
        p(box(0.235, 0.106, 0.177), gold, -0.58),
        ...[-1, 0, 1].map((i) =>
          p(drum(0.061, 0.36, 0.027, 5).rotateZ(i * 0.19), i ? 0xc1272e : 0xff5333, -0.8, i * 0.082),
        ),
      ).rotateX(-0.81);
    case "inca":
      return model(
        ...rays(16, (i) => p(gem(i % 2 ? 0.15 : 0.22).scale(0.54, 1, 0.55), i % 2 ? 0xf97c24 : gold, 0.562)),
        p(disc(0.49, 0.1), brass),
        p(disc(0.445, 0.105), gold),
        p(ring(0.364, 0.026), brass, 0, 0, 0.06),
        ...pair((s) => [
          p(box(0.19, 0.054, 0.044).rotateZ(s * 0.2), brass, 0.083, s * 0.178, 0.074),
          p(gem(0.064), navy, 0.007, s * 0.165, 0.09),
        ]),
        p(gem(0.11).scale(0.62, 1.45, 1), ivory, -0.03, 0, 0.111),
        p(box(0.235, 0.046, 0.05), brass, -0.214, 0, 0.079),
      ).rotateX(-0.85);
    case "egypt":
      return model(
        p(ring(0.147, 0.036), gold, 0.44),
        p(disc(0.127, 0.076), 0xf55327, 0.44),
        ...pair((s) => [
          ...Array.from({ length: 4 }, (_, i) =>
            p(
              gem(0.415 - i * 0.056)
                .scale(1, 0.33, 0.27)
                .rotateZ(s * (0.383 - i * 0.225)),
              i % 2 ? 0x19d2dc : gold,
              0.225 - i * 0.156,
              s * (0.492 - i * 0.042),
            ),
          ),
          p(jewel(0.25).scale(0.55, 1.35, 0.48), 0x2563d1, -0.106, s * 0.147, 0.08),
        ]),
        p(jewel(0.197), 0x1ad1b0, 0.188, 0, 0.119),
        p(box(0.047, 0.66, 0.052), ivory, -0.087, 0, 0.21),
        p(ring(0.306, 0.041).scale(1, 1.4, 1), gold, -0.063, 0, 0.046),
        p(gem(0.097), gold, -0.559),
      ).rotateX(-0.85);
    case "angkor":
      return model(
        p(drum(0.505, 0.121, 0.43, 8), brass, -0.578),
        p(drum(0.441, 0.073, 0.403, 8), gold, -0.493),
        p(box(0.716, 0.665, 0.63), gold, -0.091),
        ...pair((s) => [
          p(box(0.317, 0.056, 0.12).rotateZ(s * 0.13), brass, 0.076, 0.185 * s, 0.32),
          p(box(0.19, 0.033, 0.086), 0x422319, -0.019, 0.185 * s, 0.345),
          p(ring(0.108, 0.037).scale(1, 1.46, 1), gold, -0.134, 0.462 * s, 0.017),
        ]),
        p(gem(0.132).scale(0.58, 1, 1), ivory, -0.092, 0, 0.392),
        p(box(0.212, 0.047, 0.085), brass, -0.276, 0, 0.325),
        ...[0, 1, 2].map((i) =>
          p(drum(0.495 - 0.106 * i, 0.134, 0.454 - 0.106 * i, 8), i === 1 ? brass : gold, 0.303 + 0.126 * i),
        ),
        p(gem(0.171).scale(0.72, 1.24, 1), jade, 0.721),
        p(gem(0.091), jade, 0.293, 0, 0.463),
      ).rotateX(-0.74);
    case "atlantis":
      return model(
        p(gem(0.491).scale(0.761, 1.32, 0.79), 0x1475db),
        p(gem(0.4).scale(0.762, 1.33, 0.66), 0x38fff1, 0, 0, 0.172),
        p(gem(0.23).scale(0.65, 1.43, 0.47), 0xccffff, 0, 0, 0.36),
        ...pair((s) => [
          p(
            new T.TorusGeometry(0.51, 0.06, 6, 14, Math.PI).rotateZ(s > 0 ? Math.PI / 2 : -Math.PI / 2),
            gold,
          ),
          p(jewel(0.091), ivory, 0.22, s * 0.467, 0.075),
          ...[0, 1, 2].map((i) =>
            p(
              gem(0.231)
                .scale(0.38, 1, 0.61)
                .rotateZ(-s * (0.45 + i * 0.39)),
              i % 2 ? 0xad75ff : 0xff7b76,
              -0.159 - i * 0.147,
              s * (0.55 - i * 0.118),
              0.043,
            ),
          ),
        ]),
        p(jewel(0.096), ivory, -0.668),
      ).rotateX(-0.84);
    case "training":
      return model(p(ring(0.41, 0.101), jade), p(gem(0.21), gold)).rotateX(-0.81);
  }
}

// Simplified enamel illustrations keep the distinctive silhouette at 32px.
const artwork: Record<World, string> = {
  qin: `<path d="M32 3V59M32 47L26 60M32 47L38 60" stroke="#ef4936" stroke-width="5"/>
  <circle cx="32" cy="7" r="4" fill="none" stroke="#ffda81" stroke-width="3"/>
  <circle cx="32" cy="28" r="20" fill="#0c8977" stroke="#ffda81" stroke-width="2"/>
  <circle cx="32" cy="27" r="15" fill="#062d33" stroke="#47eab2" stroke-width="9"/>
  <path fill="none" stroke="#ceffde" stroke-width="3" d="M16 26Q18 13 32 11M40 40L46 34"/>
  <path fill="#ffe19a" d="M32 18L39 27 32 36 25 27ZM26 45H38V51H26Z"/>`,
  inca: `${Array.from({ length: 12 }, (_, i) => `<path transform="rotate(${i * 30} 32 32)" fill="${i % 2 ? "#ff8828" : "#ffdf69"}" d="M32 1L38 15 32 20 26 15Z"/>`).join("")}
  <circle cx="32" cy="32" r="19" fill="#ffb727" stroke="#fff5aa" stroke-width="2"/>
  <circle cx="32" cy="32" r="15" fill="none" stroke="#c26415" stroke-width="2"/>
  <path fill="#722e16" d="M20 25L29 27V33H24V30H20ZM44 25L35 27V33H40V30H44ZM26 38H38V41H26Z"/>
  <path fill="#fff6ad" d="M32 23L35 36H29Z"/>`,
  egypt: `<circle cx="32" cy="11" r="7" fill="#f35a37" stroke="#ffcb56" stroke-width="2"/>
  <path fill="#1bc6d1" stroke="#ffcf61" stroke-width="3" d="M24 24L3 14Q4 42 25 44ZM40 24L61 14Q60 42 39 44Z"/>
  <path stroke="#ffe591" stroke-width="3" d="M5 24L21 30M9 33L21 36M59 24L43 30M55 33L43 36"/>
  <path fill="#29489a" stroke="#ffc558" stroke-width="3" d="M32 18C14 18 16 48 32 58C48 48 50 18 32 18ZM32 30V56"/>
  <path fill="#49f8ce" d="M22 28Q32 7 42 28L32 32Z"/><path fill="#59acff" d="M22 32L29 35V48Z"/>`,
  angkor: `<path fill="#ad581a" stroke="#ffe799" stroke-width="2" d="M11 59H53L46 51V40L54 32V24H46L50 17H42L44 11H37L32 3L27 11H20L22 17H14L18 24H10V32L18 40V51Z"/>
  <path fill="#ffca47" d="M18 26H46V42L37 51H27L18 42ZM15 56H49V59H15ZM17 19H47V23H17ZM22 12H42V15H22Z"/>
  <path fill="#663418" d="M19 29L30 32V35L21 34ZM45 29L34 32V35L43 34ZM26 43H38L32 46Z"/>
  <path fill="#fff3ab" d="M32 28L35 40H29Z"/><path fill="#21edbc" d="M32 15L37 22 32 29 27 22Z"/>`,
  atlantis: `<path fill="#ff8776" d="M32 56L8 49 16 46 3 29 23 39H41L61 29 48 46 56 49Z"/>
  <path fill="none" stroke="#ffcc75" stroke-width="3" d="M15 16Q1 44 32 55Q63 44 49 16"/>
  <path fill="#1475db" stroke="#8afff1" stroke-width="2" d="M32 3L48 27 32 52 16 27Z"/>
  <path fill="#12efe2" d="M32 3L38 27 32 52 16 27Z"/><path fill="#dfffff" d="M32 8L31 27H19Z"/>
  <g fill="#fff3ce"><circle cx="14" cy="16" r="4"/><circle cx="50" cy="16" r="4"/><circle cx="32" cy="57" r="4"/></g>`,
  training:
    '<circle cx="32" cy="32" r="23" fill="none" stroke="#6efdd0" stroke-width="6"/><path fill="#ffcf64" d="M32 15L45 32 32 49 19 32Z"/>',
};
export function relicArt(id: World) {
  return `<svg aria-hidden="true" class="carving" data-relic="${id}" viewBox="0 0 64 64">${artwork[id]}</svg>`;
}
