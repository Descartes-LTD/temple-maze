import { box, drum, gem, model, pair, part as p, ring } from "./geometry";

const night = 0x152031,
  leather = 0x64392b,
  sand = 0xf9b64c,
  jade = 0x5cf9ce,
  paper = 0xffefd0,
  gold = 0xffc665,
  scarlet = 0xe43d1f;
const face = (color: number, z = 0.42) => [
  p(box(0.87, 0.35, 0.19), night, 1.23, 0, z),
  ...pair((s) => [p(box(0.21, 0.105, 0.08).rotateZ(0.2 * s), color, 1.23, s * 0.21, z + 0.11)]),
];
export const actors = {
  chr_qin_body: () =>
    model(
      p(drum(0.37, 0.69, 0.43), 0x287179, 0.71),
      p(drum(0.418, 0.126, 0.418), leather, 0.57),
      p(box(0.22, 0.165, 0.055), gold, 0.57, 0, 0.412),
      p(box(0.68, 0.63, 0.27), leather, 0.79, 0, -0.4),
      p(box(0.64, 0.29, 0.21), 0xb96b39, 0.78, 0, -0.5),
      p(box(0.76, 0.135, 0.29), sand, 1.04, 0, -0.445),
      p(drum(0.44, 0.18, 0.41), scarlet, 1.026),
      p(box(0.21, 0.54, 0.07).rotateZ(-0.46), scarlet, 0.834, 0.35, -0.615),
      p(drum(0.344, 0.474, 0.38), 0xffb97f, 1.273),
      p(drum(0.39, 0.24, 0.4), leather, 1.366, 0, -0.064),
      ...pair((s) => [p(box(0.074, 0.117, 0.083), night, 1.29, s * 0.144, 0.316)]),
      p(drum(0.65, 0.091, 0.62, 16), 0xffdd83, 1.482),
      p(drum(0.48, 0.29, 0.325, 12), sand, 1.626),
      p(drum(0.498, 0.121, 0.449, 12), leather, 1.56),
      p(drum(0.273, 0.016, 0.262, 12), 0xd48b30, 1.78),
      p(box(0.183, 0.145, 0.09), jade, 1.57, 0, 0.47),
    ),
  chr_qin_boot: () =>
    model(p(drum(0.146, 0.29, 0.153), night, -0.13), p(box(0.29, 0.24, 0.42), leather, -0.304, 0, 0.045)),
  chr_qin_sleeve: () =>
    model(
      p(drum(0.15, 0.336, 0.166), sand, -0.127),
      p(drum(0.142, 0.097), scarlet, -0.276),
      p(drum(0.115, 0.18, 0.12), leather, -0.375),
    ),
  // A separate scarf around the neck so it can trail and sway behind the
  // explorer while the body still turns and steps. Local -Z is behind.
  chr_qin_scarf: () =>
    model(
      p(drum(0.36, 0.07, 0.36, 12), scarlet, 0, 0, -0.02),
      p(drum(0.366, 0.022, 0.366, 12), 0xba8146, 0.04, 0, -0.02),
      ...[0, 1, 2, 3].map((i) =>
        p(
          box(0.34 - i * 0.045, 0.085, 0.24),
          i === 3 ? gold : i % 2 ? 0xc5321c : scarlet,
          -0.05 - i * 0.075,
          0,
          -0.3 - i * 0.215,
        ),
      ),
    ),
  prop_qin_hammer: () =>
    model(
      p(drum(0.055, 0.73, 0.049), leather, -0.56),
      p(box(0.49, 0.24, 0.26), 0x275458, -0.88),
      ...pair((s) => [p(box(0.086, 0.29, 0.31), gold, -0.88, s * 0.202)]),
      p(gem(0.119), jade, -0.88, 0, 0.139),
    ),
  grd_qin_sentinel: () =>
    model(
      p(drum(0.51, 0.884, 0.41), 0xaf3525, 0.59),
      p(drum(0.53, 0.1, 0.53), gold, 0.4),
      p(box(0.98, 0.66, 0.86), 0xc45b38, 1.27),
      p(box(1.12, 0.15, 0.98), night, 1.59),
      p(drum(0.54, 0.21, 0.38), 0xf22f23, 1.706),
      p(drum(0.18, 0.31, 0.116), gold, 1.943),
      p(box(0.21, 0.46, 0.28).rotateX(0.59), scarlet, 2.13, 0, -0.05),
      ...pair((s) => [
        p(box(0.29, 0.45, 0.52).rotateZ(0.23 * s), 0xe14329, 0.82, s * 0.58),
        p(box(0.36, 0.13, 0.58), gold, 1.004, s * 0.57),
      ]),
      ...face(0xff9058),
    ),
  grd_qin_paper: () =>
    model(
      p(drum(0.61, 0.85, 0.26, 5), 0xff64a3, 0.65),
      p(box(0.74, 0.84, 0.65), paper, 1.325),
      p(box(0.84, 0.16, 0.73), 0xf1428d, 1.71),
      p(box(0.228, 0.42, 0.05), 0xfa386e, 1.645, 0, 0.394),
      p(gem(0.08), gold, 1.64, 0, 0.43),
      ...pair((s) => [
        p(box(0.43, 0.7, 0.22).rotateZ(-0.75 * s), 0xffa4cf, 1.112, s * 0.604),
        p(box(0.265, 0.36, 0.13).rotateZ(-0.55 * s), 0xf84a9f, 1.86, s * 0.46),
        p(box(0.139, 0.16, 0.07), night, 1.236, s * 0.19, 0.324),
        p(box(0.12, 0.064, 0.076), 0xf55289, 1.116, s * 0.251, 0.328),
      ]),
    ),
  grd_qin_spirit: () =>
    model(
      p(gem(0.71).scale(0.92, 1.25, 0.92), 0x247aee, 0.94),
      p(drum(0.42, 0.17, 0.58), 0x226ba6, 0.49),
      p(drum(0.6, 0.084), gold, 0.6),
      p(drum(0.69, 0.17, 0.45), 0x2557a7, 1.433),
      p(drum(0.36, 0.23, 0.081), jade, 1.611),
      p(ring(0.714, 0.066).rotateX(1.36), 0x56caff, 0.82),
      ...pair((s) => [p(gem(0.219).scale(0.66, 1.54, 0.66), 0x4fdaff, 1.236, s * 0.74)]),
      ...face(0x76ffff, 0.47),
    ),
  grd_qin_beast: () =>
    model(
      p(box(1.04, 0.68, 1.119), 0xd75b1a, 0.65),
      p(box(1.15, 0.81, 0.774), 0xff8619, 1.071, 0, 0.247),
      ...pair((s) => [
        p(drum(0.179, 0.44, 0.201), leather, 0.267, s * 0.381, 0.376),
        p(drum(0.175, 0.44, 0.2), leather, 0.267, s * 0.381, -0.336),
        p(drum(0.213, 0.65, 0.012, 5).rotateZ(-s * 0.51), gold, 1.636, s * 0.467, 0.18),
        p(drum(0.202, 0.41, 0.024, 4), paper, 0.782, s * 0.316, 0.725),
        p(gem(0.32), 0xffbe32, 1.126, s * 0.61, 0.099),
      ]),
      ...face(0xffcc52, 0.631),
      p(box(0.53, 0.21, 0.29), 0x772e19, 0.99, 0, 0.67),
    ),
};
