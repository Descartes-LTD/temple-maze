import { relicModel } from "./relics";
import * as T from "three";
import { box, drum, gem, model, pair, part as p, ring } from "./geometry";
import { styles, type NewWorld } from "./themes";
import { costume } from "./costumes";

const ivory = 0xffefc4,
  gold = 0xf6bd4c,
  leaf = 0x498445;
const block = (size: number, h: number, top: number) =>
  drum(size * 0.707, h, top * 0.707, 4).rotateY(Math.PI / 4);
const wheel = (n: number, make: (i: number) => T.BufferGeometry) =>
  Array.from({ length: n }, (_, i) => make(i).rotateY((i * Math.PI * 2) / n));
function flower(radius: number, color: number) {
  return [
    ...wheel(8, () =>
      p(
        gem(radius * 0.52)
          .scale(0.48, 0.55, 1)
          .rotateX(-0.25),
        color,
        0.19,
        0,
        radius * 0.51,
      ),
    ),
    ...wheel(5, () =>
      p(
        gem(radius * 0.36)
          .scale(0.56, 0.63, 1)
          .rotateX(-0.86),
        0xffd8be,
        0.29,
        0,
        radius * 0.24,
      ),
    ),
    p(drum(radius * 0.16, 0.2, 0.09), gold, 0.43),
  ];
}
function coral(size: number) {
  return pair((s) => [
    p(drum(0.096, 0.68, 0.052, 5).rotateZ(s * 0.55), 0xfb6d68, 0.36 * size, s * 0.22),
    p(drum(0.061, 0.37, 0.03, 5).rotateZ(-s * 0.16), 0xff987c, 0.76 * size, s * 0.36),
    p(gem(0.086), 0xffc0a9, 0.953 * size, s * 0.33),
  ]);
}
function vines() {
  return pair((s) => [
    p(box(0.037, 0.8, 0.05), 0x406735, -0.15, s * 0.17),
    ...[0, 1, 2, 3].map((i) =>
      p(
        gem(0.166)
          .scale(1, 1.5, 0.45)
          .rotateZ((i % 2 ? 1 : -1) * 0.55),
        [0x70b553, 0x3e8a58, 0x90b44c, 0x539137][i],
        0.16 - i * 0.21,
        s * (i % 2 ? 0.22 : 0.11),
        0.037 * i,
      ),
    ),
  ]);
}
function idol(stone: number, eye: number) {
  return [
    p(block(1.03, 0.84, 0.86), stone, 0.47),
    p(box(1.12, 0.13, 1.03), stone, 0.9),
    p(block(0.89, 0.2, 0.67), stone, 1.04),
    p(block(0.62, 0.17, 0.43), stone, 1.21),
    p(box(0.176, 0.29, 0.18), stone, 0.485, 0, 0.48),
    p(box(0.4, 0.061, 0.071), eye, 0.265, 0, 0.48),
    ...pair((s) => [
      p(box(0.42, 0.104, 0.16).rotateZ(0.18 * s), stone, 0.707, s * 0.23, 0.434),
      p(box(0.244, 0.049, 0.087), eye, 0.587, s * 0.236, 0.45),
      p(box(0.14, 0.44, 0.28), stone, 0.488, s * 0.515, 0.13),
    ]),
  ];
}
function ornament(w: NewWorld) {
  const { edge, stone, trim, shade, glow } = styles[w];
  switch (w) {
    case "inca":
      return [
        ...wheel(12, (i) => p(gem(0.225).scale(0.56, 0.45, 1), i % 2 ? trim : 0xb67527, 0.13, 0, 0.712)),
        p(drum(0.56, 0.14, 0.56, 12), shade, 0.1),
        p(drum(0.48, 0.07, 0.48, 12), trim, 0.19),
        p(box(0.164, 0.084, 0.37), shade, 0.251),
        ...pair((s) => [p(box(0.122, 0.08, 0.095), shade, 0.25, s * 0.244, -0.106)]),
        p(box(0.384, 0.09, 0.068), shade, 0.242, 0, 0.295),
      ];
    case "egypt":
      return [
        p(block(1.53, 0.1, 1.43), shade, 0.052),
        p(block(1.34, 0.07, 1.24), trim, 0.127),
        p(block(1.13, 0.38, 0.705), stone, 0.35),
        p(block(0.7, 0.26, 0.42), edge, 0.68),
        p(block(0.422, 0.27, 0.01), trim, 0.946),
      ];
    case "angkor":
      return [
        ...idol(0x748370, shade),
        ...pair((s) => [
          p(
            gem(0.24)
              .scale(0.7, 1.8, 1.27)
              .rotateZ(-0.7 * s),
            leaf,
            0.374,
            s * 0.677,
          ),
        ]),
      ];
    case "atlantis":
      return [
        p(drum(0.78, 0.214, 0.62), stone, 0.114),
        ...coral(0.95),
        ...wheel(5, (i) =>
          p(gem(0.323).scale(0.45, 1.4, 0.54).rotateX(0.61), i % 2 ? edge : 0x2982b0, 0.27, 0, 0.61),
        ),
        p(new T.IcosahedronGeometry(0.238, 1), glow, 0.412, 0, 0.28),
      ];
    case "training":
      return [
        p(drum(0.78, 0.14), shade, 0.075),
        ...wheel(8, () => p(gem(0.166).scale(0.57, 0.2, 1.22), trim, 0.151, 0, 0.48)),
        p(drum(0.24, 0.048, 0.21), glow, 0.175),
      ];
  }
}

function build<W extends NewWorld>(w: W) {
  const { edge, stone, trim, shade, glow } = styles[w];
  const wall = () =>
    model(
      p(box(1.999, 0.881, 1.999), 0xeeeeff, 0.44),
      p(box(2, 0.053, 2), 0x858991, 0.904),
      p(block(1.995, 0.07, w === "inca" ? 1.81 : 1.964), 0xffffff, 0.965),
    );
  const column = () => {
    const base = [
      p(box(1.99, 0.9, 1.99), stone, 0.45),
      p(box(2, 0.08, 2), shade, 0.925),
      p(box(1.97, 0.035, 1.97), trim, 0.966),
    ];
    switch (w) {
      case "inca":
        return model(
          ...base,
          p(block(1.835, 0.13, 1.52), edge, 1.04),
          p(block(1.28, 0.08, 0.96), shade, 1.131),
          p(box(0.81, 0.035, 0.27), trim, 1.184),
          p(box(0.27, 0.037, 0.81), trim, 1.184),
          ...pair((s) => [
            p(box(0.27, 0.63, 2.01), shade, 0.51, s * 0.69),
            p(box(0.18, 0.56, 2.02), trim, 0.51, s * 0.69),
          ]),
        );
      case "egypt":
        return model(
          ...base,
          p(block(1.96, 0.91, 1.6), edge, 0.48),
          p(block(1.67, 0.085, 1.72), trim, 1.02),
          p(block(1.6, 0.1, 1.36), edge, 1.1),
          ...pair((s) => [
            p(box(2.024, 0.749, 0.18), edge, 0.44, 0, s * 0.69),
            p(box(0.18, 0.749, 2.024), edge, 0.44, s * 0.69),
          ]),
          p(drum(0.53, 0.03, 0.52, 12), trim, 1.16),
          p(drum(0.367, 0.043, 0.373, 12), 0xb24528, 1.176),
        );
      case "angkor":
        return model(
          ...base,
          p(block(1.96, 0.09, 1.63), edge, 1.027),
          p(block(1.65, 0.083, 1.38), stone, 1.106),
          ...flower(0.741, 0xc37775).map((g) => g.scale(1, 0.38, 1).translate(0, 1.136, 0)),
        );
      case "atlantis":
        return model(
          ...base,
          p(drum(0.972, 0.17, 0.69), edge, 1.024),
          p(drum(0.701, 0.08, 0.742), shade, 1.113),
          ...wheel(5, () => p(gem(0.39).scale(0.36, 0.15, 1), 0xff876f, 1.17, 0, 0.343)),
          p(drum(0.15, 0.044), ivory, 1.215),
        );
      case "training":
        return model(
          ...base,
          p(block(1.9, 0.13, 1.63), edge, 1.024),
          p(box(0.91, 0.056, 0.91).rotateY(0.785), shade, 1.119),
          p(box(0.55, 0.049, 0.55).rotateY(0.785), glow, 1.15),
        );
    }
  };
  const cornice = () => {
    switch (w) {
      case "inca":
        return model(
          p(block(1.984, 0.291, 1.69).scale(1, 1, 0.36), shade, -0.117),
          ...[-1, 0, 1].flatMap((i) => [
            p(box(0.58, 0.112, 0.45), trim, -0.12, i * 0.657, 0.17),
            p(box(0.185, 0.274, 0.3), trim, -0.114, i * 0.657, 0.23),
          ]),
        );
      case "egypt":
        return model(
          p(box(2, 0.456, 0.67), edge, -0.19),
          ...pair((s) => [p(box(2, 0.067, 0.79), trim, -0.19 + s * 0.208)]),
          ...Array.from({ length: 7 }, (_, i) =>
            p(box(0.083, 0.248, 0.12).rotateZ(0.36), i % 2 ? trim : ivory, -0.19, (i - 3) * 0.28, 0.34),
          ),
        );
      case "angkor":
        return model(
          p(block(1.99, 0.22, 1.82).scale(1, 1, 0.37), edge, -0.04),
          p(box(2, 0.122, 0.568), shade, -0.203),
          ...[-1, 0, 1].map((i) => p(drum(0.105, 0.53, 0.189, 6), stone, -0.47, i * 0.71, 0.253)),
        );
      case "atlantis":
        return model(
          p(box(2, 0.22, 0.701), shade, -0.092),
          ...Array.from({ length: 6 }, (_, i) =>
            p(box(0.39, 0.082, 0.756).rotateZ((i % 2 ? 1 : -1) * 0.53), edge, -0.1, (i - 2.5) / 3),
          ),
        );
      case "training":
        return model(p(box(2, 0.25, 0.7), edge, -0.14), p(box(2, 0.046, 0.75), trim, -0.041));
    }
  };
  const lamp = () => {
    if (w === "atlantis")
      return model(
        p(ring(0.34, 0.048), trim, 0.25),
        p(gem(0.204).scale(1, 1.42, 1), glow, 0.264),
        ...coral(0.65),
      );
    if (w === "angkor")
      return model(p(drum(0.25, 0.18, 0.36), trim), ...flower(0.41, 0xff738b), p(gem(0.148), ivory, 0.59));
    if (w === "training")
      return model(
        p(box(0.61, 0.713, 0.19), shade, 0.29),
        p(box(0.446, 0.45, 0.23).rotateZ(0.785), trim, 0.29),
        p(gem(0.182), glow, 0.29, 0, 0.144),
      );
    return model(
      p(drum(0.094, 0.624), shade, -0.14),
      p(drum(0.185, 0.218, 0.364), trim, 0.18),
      p(drum(0.37, 0.075), edge, 0.256),
      p(gem(0.234).scale(0.93, 1.66, 0.93), w === "egypt" ? glow : 0xff8517, 0.569),
      p(gem(0.122), ivory, 0.57, 0, 0.152),
    );
  };
  const tablet = () => {
    if (w === "angkor" || w === "inca") return model(...vines());
    if (w === "atlantis")
      return model(
        ...pair((s) => [
          p(
            gem(0.27)
              .scale(0.42, 2.22, 0.43)
              .rotateZ(s * 0.21),
            edge,
            0,
            0.17 * s,
          ),
          p(gem(0.102), glow, -0.468, s * 0.25),
        ]),
      );
    return model(
      p(box(0.59, 1.24, 0.12), shade),
      p(box(0.467, 1.132, 0.14), trim),
      p(ring(0.132, 0.042), edge, 0.245, 0, 0.071),
      p(box(0.064, 0.511, 0.16), edge, -0.12),
      p(box(0.39, 0.074, 0.171), edge),
    );
  };
  const gate = () => {
    const supports = pair((s) => [
      p(block(0.49, 2.33, w === "inca" ? 0.72 : 0.321).scale(1, 1, 1.4), stone, 1.165, 0.852 * s),
      ...[0.18, 1.97].map((y) => p(box(0.564, 0.174, 0.891), trim, y, 0.852 * s)),
    ]);
    const beam = [p(box(2.42, 0.298, 0.91), shade, 2.276), p(box(2.49, 0.062, 0.967), trim, 2.414)];
    switch (w) {
      case "inca":
        return model(
          ...supports,
          ...beam,
          ...ornament(w).map((g) => g.scale(0.69, 0.69, 0.69).rotateX(1.57).translate(0, 2.54, 0.378)),
        );
      case "egypt":
        return model(
          ...supports,
          ...beam,
          p(block(2.67, 0.254, 2.973).scale(1, 1, 0.45), edge, 2.58),
          ...pair((s) => [p(box(0.726, 0.165, 0.25).rotateZ(0.3 * s), trim, 2.57, 0.625 * s, 0.63)]),
          p(drum(0.333, 0.26, 0.333, 12).rotateX(1.57), 0xe24825, 2.51, 0, 0.59),
        );
      case "angkor":
        return model(...supports, ...beam, ...idol(stone, glow).map((g) => g.translate(0, 2.4, 0)));
      case "atlantis":
        return model(
          ...supports,
          p(new T.TorusGeometry(0.86, 0.201, 6, 12, Math.PI), edge, 2.08),
          ...pair((s) => [p(gem(0.28).scale(0.63, 2.35, 0.7), trim, 2.39, s * 0.88)]),
          p(gem(0.291), glow, 2.95),
        );
      case "training":
        return model(
          ...supports,
          ...beam,
          p(box(0.63, 0.63, 0.42).rotateZ(0.785), edge, 2.46, 0, 0.384),
          p(gem(0.183), glow, 2.46, 0, 0.58),
        );
    }
  };
  const banner = () => {
    const rod = [
      p(box(0.9, 0.075, 0.13), trim, 0.015, 0, 0.02),
      ...pair((s) => [
        p(drum(0.07, 0.15, 0.07, 6).rotateZ(Math.PI / 2), trim, 0.015, s * 0.47, 0.02),
        p(drum(0.045, 0.16, 0.04, 5), trim, -1.13, s * 0.22, 0.02),
      ]),
    ];
    switch (w) {
      case "inca":
        return model(
          ...rod,
          p(box(0.8, 1.02, 0.035), edge, -0.52, 0, 0.01),
          p(box(0.68, 0.9, 0.04), shade, -0.52, 0, 0.018),
          ...pair((s) => [
            p(box(0.075, 1.02, 0.045), trim, -0.52, s * 0.31, 0.02),
            p(box(0.075, 1.02, 0.045), trim, -0.52, s * 0.16, 0.02),
          ]),
          p(box(0.26, 0.26, 0.05).rotateZ(Math.PI / 4), trim, -0.45, 0, 0.045),
          p(box(0.15, 0.15, 0.055).rotateZ(Math.PI / 4), glow, -0.45, 0, 0.05),
          p(box(0.36, 0.05, 0.05), trim, -0.84, 0, 0.045),
        );
      case "egypt":
        return model(
          ...rod,
          p(box(0.8, 1.02, 0.035), ivory, -0.52, 0, 0.01),
          ...pair((s) => [
            p(box(0.085, 1.02, 0.045), edge, -0.52, s * 0.315, 0.02),
            p(box(0.045, 1.02, 0.045), trim, -0.52, s * 0.195, 0.022),
          ]),
          p(drum(0.15, 0.055, 0.15, 12).rotateX(Math.PI / 2), trim, -0.38, 0, 0.045),
          p(gem(0.085), glow, -0.38, 0, 0.075),
          p(box(0.42, 0.05, 0.05), trim, -0.82, 0, 0.045),
        );
      case "angkor":
        return model(
          ...rod,
          p(box(0.8, 0.16, 0.035), trim, -0.1, 0, 0.01),
          ...[0, 1, 2, 3, 4].map((i) =>
            p(gem(0.14).scale(1.05, 1, 0.4), i % 2 ? 0xff8a9b : 0xd9b56d, -0.32 - i * 0.17, 0, 0.02),
          ),
          p(gem(0.1), ivory, -0.3, 0, 0.07),
        );
      case "atlantis":
        return model(
          ...rod,
          ...pair((s) => [
            p(gem(0.26).scale(0.42, 2.2, 0.42).rotateZ(s * 0.16), edge, -0.55, s * 0.16, 0.01),
            p(gem(0.09), glow, s > 0 ? -1.07 : -1.02, s * 0.2, 0.03),
          ]),
          p(gem(0.17), glow, -0.45, 0, 0.03),
          p(drum(0.09, 0.05, 0.09, 8), trim, -0.72, 0, 0.03),
        );
      case "training":
        return model(
          ...rod,
          p(box(0.8, 0.7, 0.035), edge, -0.36, 0, 0.01),
          p(box(0.3, 0.3, 0.05).rotateZ(Math.PI / 4), glow, -0.36, 0, 0.04),
          p(box(0.4, 0.05, 0.05), trim, -0.72, 0, 0.04),
        );
    }
  };
  const beacon = () => {
    switch (w) {
      case "inca":
        return model(
          p(drum(0.3, 0.06, 0.3, 8), shade, 0.03),
          p(drum(0.22, 0.28, 0.16, 8), trim, 0.2),
          p(drum(0.36, 0.06, 0.4, 12), trim, 0.39),
          p(ring(0.37, 0.035, 16).rotateX(Math.PI / 2), glow, 0.43),
          ...wheel(8, (i) =>
            p(gem(0.16).scale(0.5, 1.2, 0.7), i % 2 ? trim : glow, 0.62, 0, 0.25),
          ),
          p(gem(0.17), glow, 0.62),
        );
      case "egypt":
        return model(
          p(drum(0.3, 0.055, 0.3, 8), trim, 0.028),
          ...[-1, 0, 1].map((s) =>
            p(box(0.075, 0.4, 0.075).rotateZ(s * 0.24), shade, 0.2, s * 0.16, s === 0 ? 0.05 : -0.02),
          ),
          p(drum(0.26, 0.24, 0.4, 10), 0x4a3a2c, 0.5),
          p(drum(0.33, 0.085, 0.42, 10), trim, 0.6),
          p(ring(0.365, 0.034, 16).rotateX(Math.PI / 2), trim, 0.655),
          p(drum(0.31, 0.06, 0.34, 10), edge, 0.665),
          p(gem(0.21).scale(0.82, 1.75, 0.82), glow, 0.86),
          p(gem(0.1), ivory, 1.02),
        );
      case "angkor":
        return model(
          p(drum(0.34, 0.06, 0.34, 10), shade, 0.03),
          p(drum(0.22, 0.34, 0.16, 8), stone, 0.21),
          p(drum(0.38, 0.08, 0.42, 12), trim, 0.4),
          ...flower(0.45, 0xff738b),
          p(gem(0.15), glow, 0.66),
        );
      case "atlantis":
        return model(
          p(drum(0.34, 0.08, 0.4, 10), shade, 0.04),
          p(drum(0.26, 0.26, 0.2, 10), stone, 0.2),
          ...coral(0.75),
          p(gem(0.2), glow, 0.7),
          p(ring(0.3, 0.04, 14).rotateX(Math.PI / 2), trim, 0.44),
        );
      case "training":
        return model(
          p(drum(0.3, 0.06, 0.3, 8), shade, 0.03),
          p(box(0.34, 0.34, 0.34).rotateY(0.785), edge, 0.25),
          p(gem(0.24), glow, 0.56),
          p(ring(0.33, 0.04, 14).rotateX(Math.PI / 2), trim, 0.44),
        );
    }
  };
  const relic = () => relicModel(w);
  const sides = { inca: 4, egypt: 6, angkor: 8, atlantis: 10, training: 12 }[w];
  const parts = {
    path: () => model(p(box(1.994, 0.18, 1.994), 0xffffff, -0.09)),
    wall,
    column,
    relief: () => model(...ornament(w)),
    cornice,
    lamp,
    tablet,
    altar: () =>
      model(
        p(drum(0.927, 0.027, 0.919, sides), shade, 0.018),
        p(new T.RingGeometry(0.667, 0.76, sides).rotateX(-1.57), 0xffffff, 0.04),
        ...wheel(sides, () => p(gem(0.153).scale(0.52, 0.066, 1), 0xffffff, 0.052, 0, 0.471)),
      ),
    seal: () =>
      model(
        p(drum(0.891, 0.077, 0.828, sides), shade, 0.049),
        p(ring(0.526, 0.062, sides).rotateX(1.57), trim, 0.119),
        ...wheel(sides, () => p(gem(0.196).scale(0.54, 0.25, 1), glow, 0.16, 0, 0.611)),
        p(gem(0.306), glow, 0.192),
      ),
    stand: () =>
      model(
        p(drum(0.621, 0.136, 0.492, sides), stone, 0.07),
        p(drum(0.501, 0.069, 0.481, sides), trim, 0.156),
        p(drum(0.367, 0.18, 0.501, sides), edge, 0.284),
        p(drum(0.536, 0.068, 0.512, sides), shade, 0.393),
      ),
    gate,
    banner,
    beacon,
    relic,
    red: () => costume(w, "red"),
    pink: () => costume(w, "pink"),
    blue: () => costume(w, "blue"),
    orange: () => costume(w, "orange"),
  };
  return parts;
}

type Modules = ReturnType<typeof build>;
export type Part = keyof Modules;
type Name<K extends Part> = K extends "red" | "pink" | "blue" | "orange"
  ? "grd"
  : K extends "relic" | "stand" | "seal" | "altar" | "gate"
    ? "prop"
    : "env";
type Keys<W extends NewWorld> = { [K in Part]: `${Name<K>}_${W}_${K}` };
function register<W extends NewWorld>(world: W) {
  const modules = build(world);
  const names = {} as Keys<W>;
  const shapes = {} as Record<Keys<W>[Part], () => T.BufferGeometry>;
  for (const key of Object.keys(modules) as Part[]) {
    const kind = ["red", "pink", "blue", "orange"].includes(key)
      ? "grd"
      : ["relic", "gate", "stand", "seal", "altar"].includes(key)
        ? "prop"
        : "env";
    const id = `${kind}_${world}_${key}` as Keys<W>[Part];
    Object.assign(names, { [key]: id });
    shapes[id] = modules[key];
  }
  return { names, shapes };
}

const inca = register("inca"),
  egypt = register("egypt"),
  angkor = register("angkor"),
  atlantis = register("atlantis"),
  training = register("training");
export const worldShapes = {
  ...inca.shapes,
  ...egypt.shapes,
  ...angkor.shapes,
  ...atlantis.shapes,
  ...training.shapes,
};
export const kits = {
  qin: {
    wall: "env_qin_wall",
    path: "env_qin_path",
    column: "env_qin_column",
    cornice: "env_qin_eaves",
    lamp: "env_qin_lamp",
    tablet: "env_qin_tablet",
    relief: "env_qin_relief",
    banner: "env_qin_banner",
    beacon: "env_qin_brazier",
    gate: "prop_qin_gate",
    seal: "prop_qin_seal",
    stand: "prop_qin_stand",
    altar: "prop_qin_altar",
    relic: "prop_qin_jade",
    red: "grd_qin_sentinel",
    pink: "grd_qin_paper",
    blue: "grd_qin_spirit",
    orange: "grd_qin_beast",
  },
  inca: inca.names,
  egypt: egypt.names,
  angkor: angkor.names,
  atlantis: atlantis.names,
  training: training.names,
} as const;
