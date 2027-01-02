import { relicModel } from "./relics";
import * as T from "three";
import { box, drum, gem, model, pair, part as p, ring } from "./geometry";

export const qin = {
  fog: 0x0b1c2d,
  ink: 0x0d1c27,
  brick: 0x314955,
  tile: 0x467371,
  bronze: 0xba8146,
  gold: 0xffcd77,
  cinnabar: 0xb63023,
  lacquer: 0x631c1c,
  jade: 0x67ffcd,
  cream: 0xffe9ab,
};
const { ink, brick, tile, bronze, gold, cinnabar, lacquer, jade, cream } = qin;
const diamond = (w: number, h: number) => box(w, h, w).rotateY(Math.PI / 4);
const roof = (width: number, y: number) => [
  p(box(width, 0.14, 0.85), ink, y),
  p(box(width, 0.07, 0.91), bronze, y + 0.085),
  p(box(width * 0.86, 0.18, 0.67), tile, y + 0.18),
  ...pair((s) => [
    p(box(0.48, 0.12, 0.88).rotateZ(0.37 * s), tile, y + 0.14, s * width * 0.44),
    p(drum(0.062, 0.34, 0.018, 6), gold, y + 0.34, s * width * 0.51),
  ]),
];

export const qinShapes = {
  env_qin_path: () => model(p(box(1.994, 0.18, 1.994), 0xffffff, -0.09)),
  env_qin_wall: () =>
    model(
      p(box(1.997, 0.87, 1.997), 0xb5c2c8, 0.435),
      p(box(2, 0.04, 2), 0x455e69, 0.89),
      p(box(1.994, 0.085, 1.994), 0xffffff, 0.951),
    ),
  env_qin_relief: () =>
    model(
      p(drum(0.93, 0.042, 0.93, 8), ink, 0.021),
      p(drum(0.86, 0.035, 0.86, 8), 0x896441, 0.05),
      p(drum(0.82, 0.045, 0.82, 8), 0x26414a, 0.072),
      p(diamond(0.97, 0.035), 0x52746b, 0.103),
      p(diamond(0.88, 0.047), ink, 0.128),
      p(diamond(0.39, 0.046), 0x9e7846, 0.166),
      p(diamond(0.29, 0.052), tile, 0.192),
      ...[0, 1, 2, 3].flatMap((i) => [
        p(box(0.08, 0.023, 0.4), 0xb48c5c, 0.174, 0.33, 0.13).rotateY((i * Math.PI) / 2),
        p(box(0.21, 0.023, 0.08), 0xb48c5c, 0.174, 0.263, 0.31).rotateY((i * Math.PI) / 2),
        p(box(0.12, 0.041, 0.12), 0x8da290, 0.157, 0.536, 0.536).rotateY((i * Math.PI) / 2),
      ]),
    ),
  env_qin_column: () =>
    model(
      p(box(1.99, 0.98, 1.99), brick, 0.49),
      ...pair((s) => [
        p(box(0.25, 0.92, 2), lacquer, 0.5, s * 0.76),
        p(box(2, 0.92, 0.25), cinnabar, 0.5, 0, s * 0.76),
        p(box(0.29, 0.09, 2.02), bronze, 0.21, s * 0.76),
        p(box(2.02, 0.09, 0.29), bronze, 0.21, 0, s * 0.76),
      ]),
      p(box(2, 0.045, 2), bronze, 0.84),
      p(box(2, 0.1, 2), ink, 0.908),
      p(box(1.91, 0.04, 1.91), tile, 0.98),
      p(box(1.78, 0.025, 1.78), ink, 1.005),
      p(diamond(1.04, 0.025), bronze, 1.024),
      p(diamond(0.93, 0.02), lacquer, 1.04),
      p(diamond(0.71, 0.012), cinnabar, 1.055),
      p(diamond(0.34, 0.017), gold, 1.064),
      p(diamond(0.18, 0.019), ink, 1.067),
      ...[-1, 1].flatMap((s) =>
        pair((a) => [p(drum(0.065, 0.015, 0.065, 6), bronze, 1.024, s * 0.74, a * 0.74)]),
      ),
    ),
  // A row of ceramic barrel tiles with bronze end caps and a red bracket.
  env_qin_eaves: () =>
    model(
      p(box(2, 0.24, 0.65), lacquer, -0.26, 0, 0.03),
      p(box(2, 0.052, 0.7), bronze, -0.18, 0, 0.05),
      p(box(2, 0.09, 0.92).rotateX(0.29), ink, -0.035),
      ...Array.from({ length: 7 }, (_, i) =>
        p(
          new T.CylinderGeometry(0.115, 0.115, 0.94, 6, 1, true).rotateX(Math.PI / 2 + 0.29),
          i % 2 ? tile : 0x355f64,
          -0.01,
          (i - 3) * 0.285,
        ),
      ),
      p(box(2, 0.08, 0.09), bronze, 0.14, 0, -0.42),
      p(box(2, 0.16, 0.17), brick, 0.17, 0, -0.43),
      p(box(0.24, 0.26, 0.4), cinnabar, -0.47, 0, 0.18),
      p(box(0.64, 0.1, 0.3), cinnabar, -0.36, 0, 0.24),
      p(box(0.13, 0.14, 0.1), gold, -0.46, 0, 0.38),
    ),
  env_qin_lamp: () =>
    model(
      p(box(0.115, 0.15, 0.57), bronze, 0.68, 0, -0.23),
      p(drum(0.29, 0.16, 0.12, 6), tile, 0.59),
      p(drum(0.36, 0.07, 0.36, 6), bronze, 0.5),
      p(drum(0.24, 0.51, 0.29, 6), cinnabar, 0.22),
      p(drum(0.252, 0.38, 0.29, 6), 0xffae42, 0.23),
      p(drum(0.21, 0.09, 0.28, 6), bronze, -0.055),
      p(drum(0.04, 0.19, 0.037, 5), gold, -0.18),
      p(drum(0.057, 0.21, 0.032, 6), cinnabar, -0.36),
    ),
  env_qin_tablet: () =>
    model(
      p(box(0.44, 0.95, 0.06), lacquer),
      p(box(0.37, 0.91, 0.08), 0xffc571),
      p(box(0.28, 0.045, 0.09), cinnabar, 0.29),
      p(box(0.065, 0.42, 0.09).rotateZ(-0.12), cinnabar, -0.02),
      p(box(0.22, 0.19, 0.093).rotateZ(Math.PI / 4), cinnabar, -0.09),
      p(box(0.09, 0.09, 0.1).rotateZ(Math.PI / 4), cream, -0.09),
    ),
  // A hanging cinnabar banner with bronze rod, gold trim and a jade seal.
  // Anchored at its top so it can sway from the eaves.
  env_qin_banner: () =>
    model(
      p(box(0.9, 0.075, 0.13), bronze, 0.015, 0, 0.02),
      ...pair((s) => [
        p(drum(0.075, 0.15, 0.075, 6).rotateZ(Math.PI / 2), gold, 0.015, s * 0.47, 0.02),
        p(drum(0.045, 0.16, 0.04, 5), cinnabar, -1.13, s * 0.22, 0.02),
      ]),
      p(box(0.8, 1.02, 0.035), cinnabar, -0.52, 0, 0.01),
      p(box(0.68, 0.9, 0.04), lacquer, -0.52, 0, 0.018),
      ...pair((s) => [p(box(0.035, 1.02, 0.045), gold, -0.52, s * 0.382, 0.02)]),
      p(box(0.82, 0.06, 0.05), gold, 0, 0, 0.02),
      p(box(0.82, 0.055, 0.05), bronze, -1.03, 0, 0.02),
      p(box(0.29, 0.29, 0.05).rotateZ(Math.PI / 4), gold, -0.47, 0, 0.045),
      p(box(0.2, 0.2, 0.055).rotateZ(Math.PI / 4), ink, -0.47, 0, 0.05),
      p(box(0.09, 0.09, 0.06).rotateZ(Math.PI / 4), jade, -0.47, 0, 0.055),
      p(box(0.3, 0.035, 0.05), gold, -0.86, 0, 0.045),
    ),
  // A bronze tripod brazier with embers and a flame, used on tall Qin pillars.
  env_qin_brazier: () =>
    model(
      p(drum(0.3, 0.055, 0.3, 8), bronze, 0.028),
      ...[-1, 0, 1].map((s) =>
        p(box(0.075, 0.4, 0.075).rotateZ(s * 0.24), bronze, 0.2, s * 0.16, s === 0 ? 0.05 : -0.02),
      ),
      p(drum(0.26, 0.24, 0.4, 10), 0x4a2f1c, 0.5),
      p(drum(0.33, 0.085, 0.42, 10), bronze, 0.6),
      p(ring(0.365, 0.034, 16).rotateX(Math.PI / 2), gold, 0.655),
      p(drum(0.31, 0.06, 0.34, 10), 0xff6d1c, 0.665),
      p(gem(0.21).scale(0.82, 1.75, 0.82), 0xffa63a, 0.86),
      p(gem(0.1), 0xfff1b8, 1.02),
      ...pair((s) => [p(box(0.06, 0.22, 0.06).rotateZ(s * 0.42), gold, 0.68, s * 0.33)]),
    ),
  prop_qin_gate: () =>
    model(
      ...pair((s) => [
        p(drum(0.23, 2.1, 0.16), cinnabar, 1.05, s * 0.8),
        p(box(0.51, 0.36, 0.58), tile, 0.18, s * 0.8),
        p(drum(0.24, 0.14), bronze, 0.4, s * 0.8),
        p(box(0.56, 0.16, 0.54), bronze, 1.92, s * 0.8),
        p(box(0.29, 0.46, 0.53).rotateZ(0.64 * s), lacquer, 1.97, s * 0.59),
      ]),
      p(box(2.27, 0.29, 0.64), lacquer, 2.15),
      ...roof(2.58, 2.34),
      p(box(0.72, 0.41, 0.74), bronze, 2.12),
      p(box(0.61, 0.32, 0.77), ink, 2.12),
      p(gem(0.18), jade, 2.12, 0, 0.41),
    ),
  prop_qin_altar: () =>
    model(
      p(drum(0.9, 0.022, 0.9, 8), ink, 0.014),
      p(drum(0.84, 0.028, 0.84, 8), bronze, 0.022),
      p(drum(0.76, 0.028, 0.76, 8), brick, 0.03),
      p(new T.RingGeometry(0.43, 0.51, 12).rotateX(-Math.PI / 2), 0xffffff, 0.053),
      p(diamond(0.49, 0.012), 0xffffff, 0.053),
      p(diamond(0.23, 0.016), ink, 0.058),
    ),
  prop_qin_seal: () =>
    model(
      p(diamond(1.24, 0.07), bronze),
      p(diamond(1.14, 0.08), lacquer),
      p(ring(0.46, 0.055).rotateX(Math.PI / 2), gold, 0.05),
      p(diamond(0.44, 0.15), jade, 0.09),
      p(diamond(0.2, 0.18), ink, 0.09),
    ),
  prop_qin_jade: () => relicModel("qin"),
  prop_qin_coin: () =>
    model(
      p(drum(0.293, 0.09, 0.293, 16).rotateX(Math.PI / 2), 0xed961e),
      p(drum(0.245, 0.109, 0.245, 16).rotateX(Math.PI / 2), 0xffda58),
      p(box(0.193, 0.193, 0.125), 0xfff9b0),
      p(box(0.13, 0.13, 0.135), 0xa44a08),
      p(box(0.19, 0.035, 0.14), 0xfffee7, 0.2),
    )
      .rotateX(-0.65)
      .translate(0, 0.5, 0),
  prop_qin_gem: () =>
    model(
      p(drum(0.01, 0.58, 0.43, 7), 0xffffff, 0.69),
      p(drum(0.43, 0.22, 0.24, 7), 0xeaffff, 1.09),
      p(gem(0.095), 0xffffff, 1.23),
    ),
  prop_qin_stand: () =>
    model(
      p(drum(0.64, 0.115, 0.56), ink, 0.062),
      p(drum(0.56, 0.048, 0.58), bronze, 0.136),
      p(drum(0.48, 0.19, 0.38), tile, 0.25),
      p(drum(0.41, 0.075, 0.52), gold, 0.38),
      p(drum(0.52, 0.032), ink, 0.42),
    ),
  prop_qin_speed: () =>
    model(
      ...pair((s) => [p(box(0.21, 0.6, 0.17).rotateZ(-0.48), gold, s * 0.19, s * 0.105)]),
      p(box(0.62, 0.15, 0.19), cream),
    ),
  prop_qin_phase: () => model(p(ring(0.34, 0.08), 0x93f6ff), p(gem(0.22), 0x4ccffe)),
  prop_qin_petrify: () =>
    model(p(new T.IcosahedronGeometry(0.46), 0xb5b2ff), p(ring(0.39, 0.046).rotateX(-1.22), cream)),
  prop_qin_smoke: () =>
    model(
      p(new T.IcosahedronGeometry(0.35, 1), 0xac74e9),
      p(box(0.14, 0.19, 0.15), bronze, 0.36),
      p(gem(0.095), gold, 0.53),
    ),
  prop_qin_light_foot: () =>
    model(...pair((s) => [p(drum(0.083, 0.61, 0.16, 6).rotateZ(-0.33), 0x62ffab, s * 0.11, s * 0.19)])),
  prop_qin_trap: () =>
    model(
      ...[-1, 0, 1].map((s) => p(drum(0.132, 0.58, 0.018, 4).rotateZ(-s * 0.33), 0xff7647, 0, s * 0.25)),
      p(box(0.8, 0.1, 0.25), gold, -0.23),
    ),
  vfx_qin_shard: () => model(p(gem(0.09).scale(1, 1.7, 1), 0xffffff)),
  vfx_qin_beam: () => model(p(new T.CylinderGeometry(0.36, 0.68, 4.8, 12, 1, true), 0xffffff, 2.4)),
};
