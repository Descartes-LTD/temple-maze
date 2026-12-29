import * as T from "three";
import { box, drum, gem, model, pair, part as p, ring } from "./geometry";
import { styles, type NewWorld } from "./themes";
import type { GuardianId } from "../../core/types";

const gold = 0xffc75c,
  porcelain = 0xffedd0,
  dark = 0x172137;
const colors = { red: 0xff3427, pink: 0xff68ae, blue: 0x288cff, orange: 0xff8616 };
const eye = (x: number, y: number, z: number) =>
  pair((s) => [p(box(0.225, 0.138, 0.097).rotateZ(0.14 * s), porcelain, y, s * x, z)]);
const wing = (base: number, color: number, tip: number) =>
  pair((s) =>
    [0, 1, 2].map((i) =>
      p(
        gem(0.45 - i * 0.04)
          .scale(0.363, 1, 0.355)
          .rotateZ(-s * (0.551 + i * 0.338)),
        i === 1 ? tip : color,
        base + 0.226 - i * 0.233,
        s * (0.567 + 0.086 * i),
        -0.163,
      ),
    ),
  );
const fins = (base: number, tint: number) =>
  pair((s) => [
    p(
      gem(0.424)
        .scale(0.417, 1, 0.263)
        .rotateZ(-s * 0.655),
      tint,
      base,
      s * 0.515,
    ),
    p(
      gem(0.302)
        .scale(0.513, 1, 0.32)
        .rotateZ(-s * 0.967),
      gold,
      base - 0.214,
      s * 0.542,
    ),
  ]);
const crest = (n: number, color: number, y: number) =>
  Array.from({ length: n }, (_, i) => {
    const a = (i - (n - 1) * 0.5) * 0.475;
    return p(
      gem(0.389).scale(0.424, 1, 0.375).rotateZ(-a),
      i % 2 ? color : gold,
      y + Math.cos(a) * 0.415,
      Math.sin(a) * 0.552,
      -0.142,
    );
  });
const legs = (color: number) =>
  pair((s) => [-1, 1].map((a) => p(drum(0.15, 0.475, 0.172, 6), color, 0.268, s * 0.372, a * 0.331)));

export function costume(w: NewWorld, id: GuardianId) {
  const color = colors[id],
    { trim, edge, glow, shade } = styles[w];
  const body = [
    p(drum(0.536, 0.759, 0.354, 7), color, 0.524),
    p(drum(0.46, 0.108, 0.473), trim, 0.573),
    p(drum(0.428, 0.121, 0.55), shade, 0.925),
  ];
  const mask = [
    p(drum(0.461, 0.67, 0.531), color, 1.311),
    p(box(0.788, 0.328, 0.233), dark, 1.327, 0, 0.349),
    ...eye(0.192, 1.345, 0.474),
    p(drum(0.579, 0.117, 0.556), color, 1.633),
  ];
  const paws = pair((s) => [
    p(drum(0.155, 0.436, 0.196).rotateZ(s * 0.324), color, 0.763, s * 0.511),
    p(gem(0.163), trim, 0.544, s * 0.601),
  ]);
  if (w === "training")
    return model(
      p(drum(0.407, 0.125, 0.348), shade, 0.077),
      p(drum(0.092, 0.933), trim, 0.567),
      p(box(1.294, 0.127, 0.181), trim, 0.927),
      p(drum(0.538, 0.179, 0.538, 12).rotateX(1.57), color, 0.815),
      p(drum(0.428, 0.198, 0.428, 12).rotateX(1.57), porcelain, 0.815),
      p(drum(0.248, 0.217, 0.248, 12).rotateX(1.57), color, 0.815),
      p(drum(0.115, 0.239, 0.115, 12).rotateX(1.57), shade, 0.815),
      p(drum(0.311, 0.424, 0.331), shade, 1.486),
      ...eye(0.144, 1.493, 0.297),
      p(drum(0.525, 0.155, 0.218), edge, 1.753),
      p(gem(0.125), glow, 1.903),
    );

  switch (w) {
    case "inca":
      switch (id) {
        case "red":
          return model(
            ...body,
            ...paws,
            ...mask,
            ...crest(7, color, 1.492),
            p(box(0.18, 0.469, 0.135), gold, 1.256, 0, 0.457),
            ...pair((s) => [p(drum(0.113, 0.274), gold, 1.173, 0.517 * s, 0.135)]),
          );
        case "pink":
          return model(
            ...legs(color),
            p(box(1.118, 0.737, 1.078), color, 0.687),
            p(box(1.159, 0.748, 0.818), color, 1.177, 0, 0.211),
            p(box(0.624, 0.267, 0.366), porcelain, 0.994, 0, 0.617),
            p(gem(0.112), shade, 1.062, 0, 0.802),
            ...pair((s) => [
              p(drum(0.194, 0.193, 0.194, 7).rotateX(1.57), shade, 1.54, s * 0.442, 0.202),
              p(box(0.216, 0.109, 0.076), dark, 1.26, s * 0.291, 0.636),
              p(drum(0.091, 0.093, 0.091, 6), dark, 1.563, s * 0.224, 0.356),
              p(drum(0.081, 0.219, 0.061), porcelain, 0.836, s * 0.254, 0.711),
            ]),
          );
        case "blue":
          return model(
            p(ring(0.373, 0.166).rotateX(1.57), color, 0.302),
            p(drum(0.255, 0.916, 0.306), color, 0.824),
            ...mask,
            ...wing(1.235, color, gold),
            p(box(0.43, 0.18, 0.312), edge, 1.093, 0, 0.498),
            p(box(0.074, 0.053, 0.31), 0xf75139, 1.01, 0, 0.744),
          );
        case "orange":
          return model(
            p(box(1.166, 0.211, 1.131), shade, 0.16),
            p(box(1.063, 1.316, 1.023), color, 0.906),
            p(box(1.299, 0.146, 1.173), gold, 1.621),
            p(box(0.813, 0.228, 0.836), color, 1.802),
            p(box(0.983, 0.23, 0.099), dark, 1.212, 0, 0.525),
            ...eye(0.293, 1.222, 0.587),
            p(box(0.252, 0.546, 0.247), gold, 1.059, 0, 0.611),
            p(box(0.626, 0.081, 0.114), shade, 0.601, 0, 0.501),
          );
      }
      break;
    case "egypt":
      switch (id) {
        case "red":
          return model(
            ...body,
            ...paws,
            ...mask,
            p(box(0.479, 0.281, 0.502), dark, 1.127, 0, 0.532),
            p(gem(0.115), gold, 1.257, 0, 0.767),
            ...pair((s) => [
              p(drum(0.227, 0.74, 0.021, 4).rotateZ(s * -0.178), dark, 1.904, s * 0.324),
              p(gem(0.208).scale(0.551, 1.32, 0.306), color, 1.906, s * 0.333, 0.107),
              p(box(0.154, 0.498, 0.461), gold, 1.25, 0.502 * s),
            ]),
          );
        case "pink":
          return model(
            ...body,
            ...mask,
            ...paws,
            ...[0, 1, 2, 3].map((i) =>
              p(
                drum(0.532 - i * 0.013, 0.109, 0.525 - i * 0.013).rotateZ(i % 2 ? 0.109 : -0.106),
                porcelain,
                0.324 + i * 0.251,
              ),
            ),
            p(drum(0.552, 0.146, 0.513).rotateZ(0.096), porcelain, 1.561),
            p(drum(0.498, 0.183, 0.327), color, 1.749),
            p(box(0.662, 0.109, 0.245).rotateZ(0.176), porcelain, 0.65, 0.419, -0.253),
          );
        case "blue":
          return model(
            ...body,
            ...mask,
            ...wing(1.168, color, porcelain),
            p(drum(0.046, 0.52, 0.214, 5).rotateX(-1.26), gold, 1.105, 0, 0.523),
            p(drum(0.321, 0.093, 0.321, 12).rotateX(1.57), 0xff7533, 1.828),
            p(ring(0.32, 0.048), gold, 1.828),
          );
        case "orange":
          return model(
            p(new T.IcosahedronGeometry(0.683, 1).scale(0.928, 1.114, 1.115), color, 0.834),
            ...pair((s) => [
              p(new T.IcosahedronGeometry(0.493).scale(0.626, 0.875, 1.143), gold, 1.276, s * 0.337, -0.057),
              ...[0, 1, 2].map((i) =>
                p(box(0.523, 0.09, 0.109).rotateZ(s * 0.546), edge, 0.42, s * 0.56, i * 0.347 - 0.36),
              ),
            ]),
            p(box(0.723, 0.32, 0.431), dark, 0.937, 0, 0.62),
            ...eye(0.18, 0.94, 0.852),
          );
      }
      break;
    case "angkor":
      switch (id) {
        case "red":
          return model(
            ...body,
            ...mask,
            ...paws,
            p(drum(0.424, 0.412, 0.106), trim, 1.855),
            ...pair((s) => [
              p(drum(0.108, 0.416, 0.012, 5).rotateZ(0.333 * s), porcelain, 1.033, 0.301 * s, 0.507),
              p(
                gem(0.251)
                  .scale(1, 1.4, 0.533)
                  .rotateZ(-0.32 * s),
                color,
                1.431,
                s * 0.553,
              ),
            ]),
          );
        case "pink":
          return model(
            ...body,
            ...mask,
            ...fins(1.481, color),
            p(drum(0.579, 0.31, 0.204, 9), color, 0.326),
            ...[0, 1, 2].map((i) =>
              p(drum(0.364 - i * 0.095, 0.188, 0.178 - i * 0.072), gold, 1.763 + 0.164 * i),
            ),
            ...pair((s) => [
              p(drum(0.094, 0.626, 0.129).rotateZ(-1.171 * s), gold, 0.942, 0.632 * s),
              p(gem(0.133), color, 1.126, 0.915 * s),
            ]),
          );
        case "blue":
          return model(
            ...[0, 1].map((i) => p(ring(0.422 - i * 0.105, 0.152).rotateX(1.57), color, 0.27 + i * 0.222)),
            p(drum(0.198, 0.773, 0.219), glow, 0.898),
            ...mask,
            ...pair((s) => [
              p(drum(0.179, 0.74, 0.123).rotateZ(-s * 0.44), edge, 1.131, s * 0.507),
              p(gem(0.268).scale(0.885, 1.38, 1), color, 1.514, s * 0.651),
              p(gem(0.118), trim, 1.86, s * 0.641),
            ]),
          );
        case "orange":
          return model(
            ...legs(color),
            p(drum(0.462, 0.758, 0.551), trim, 0.688),
            ...Array.from({ length: 9 }, (_, i) =>
              p(gem(0.256), color, 1.157 + Math.cos(i * 0.698) * 0.543, Math.sin(i * 0.698) * 0.55, 0.066),
            ),
            p(drum(0.441, 0.654, 0.498), trim, 1.161, 0, 0.189),
            p(box(0.692, 0.268, 0.27), dark, 1.273, 0, 0.508),
            ...eye(0.181, 1.296, 0.651),
            p(drum(0.19, 0.273), color, 1.021, 0, 0.604),
          );
      }
      break;
    case "atlantis":
      switch (id) {
        case "red":
          return model(
            ...body,
            ...mask,
            ...fins(1.183, trim),
            p(drum(0.057, 1.638), gold, 0.838, 0.654, 0.399),
            ...[-1, 0, 1].map((i) => p(drum(0.085, 0.408, 0.006, 5), glow, 1.758, 0.652 + i * 0.177, 0.399)),
            p(box(0.502, 0.098, 0.128), gold, 1.55, 0.65, 0.395),
          );
        case "pink":
          return model(
            p(drum(0.105, 0.917, 0.416), color, 0.687),
            ...mask,
            ...fins(1.522, color),
            p(ring(0.454, 0.089).rotateX(1.19), trim, 0.522),
            ...pair((s) => [
              p(
                gem(0.257)
                  .scale(1, 0.621, 1.279)
                  .rotateZ(s * 0.446),
                color,
                0.257,
                s * 0.214,
                -0.285,
              ),
            ]),
          );
        case "blue":
          return model(
            ...Array.from({ length: 7 }, (_, i) =>
              p(
                drum(0.049, 0.836, 0.103, 5).rotateZ(0.294),
                i % 2 ? glow : color,
                0.643,
                Math.cos(i * 0.897) * 0.419,
                Math.sin(i * 0.897) * 0.419,
              ),
            ),
            p(drum(0.762, 0.525, 0.487, 12), color, 1.39),
            p(drum(0.474, 0.226, 0.166, 12), glow, 1.747),
            p(drum(0.725, 0.112, 0.749, 12), glow, 1.104),
            p(box(0.694, 0.23, 0.163), dark, 1.345, 0, 0.556),
            ...eye(0.168, 1.347, 0.65),
          );
        case "orange":
          return model(
            p(drum(0.513, 0.644, 0.631, 7), color, 0.734),
            ...pair((s) => [
              p(box(0.125, 0.469, 0.123), trim, 1.167, s * 0.224, 0.309),
              p(gem(0.165), dark, 1.403, s * 0.224, 0.309),
              p(gem(0.067), porcelain, 1.426, s * 0.224, 0.432),
              p(drum(0.214, 0.449, 0.339, 6), color, 1.128, 0.681 * s, 0.062),
              ...pair((a) => [
                p(drum(0.144, 0.255, 0.01, 5).rotateZ(a * 0.448), trim, 1.447, s * 0.681 + a * 0.152, 0.071),
              ]),
              ...[0, 1, 2].map((i) =>
                p(box(0.121, 0.69, 0.139).rotateZ(0.726 * s), color, 0.424, s * 0.456, i * 0.319 - 0.314),
              ),
            ]),
          );
      }
  }
}
