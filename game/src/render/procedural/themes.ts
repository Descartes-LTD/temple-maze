import { temples, type Temple } from "../../data/levels/balance";

export const worlds = [...temples, "training"] as const;
export type World = (typeof worlds)[number];
export type NewWorld = Exclude<World, "qin">;
export function worldFor(theme: string): World | undefined {
  return worlds.find((w) => w === theme);
}
export type Style = {
  stone: number;
  edge: number;
  trim: number;
  shade: number;
  glow: number;
  haze: number;
  sunlight: number;
  rim: number;
  lamp: number;
  tile: string;
  path: string;
  map: string;
  ink: string;
  highlight: string;
};
export const styles: Record<World, Style> = {
  qin: {
    stone: 0x314955,
    edge: 0x467371,
    trim: 0xba8146,
    shade: 0x0d1c27,
    glow: 0x67ffcd,
    haze: 0x0b1c2d,
    sunlight: 0xffdfa9,
    rim: 0x749aba,
    lamp: 0xff7217,
    tile: "#405764",
    path: "#bcb298",
    map: "#436666",
    ink: "#791f19",
    highlight: "#ffe09d",
  },
  inca: {
    stone: 0x526648,
    edge: 0x91a34b,
    trim: 0xe9a336,
    shade: 0x28302a,
    glow: 0xffd659,
    haze: 0x183a39,
    sunlight: 0xffedba,
    rim: 0x81dec1,
    lamp: 0xff9324,
    tile: "#67734b",
    path: "#dfc598",
    map: "#58694a",
    ink: "#335016",
    highlight: "#ffe491",
  },
  egypt: {
    stone: 0xb5663d,
    edge: 0x1e5594,
    trim: 0xf6b646,
    shade: 0x1d2538,
    glow: 0x44eaff,
    haze: 0x442239,
    sunlight: 0xffd29b,
    rim: 0x8db4ff,
    lamp: 0x24abff,
    tile: "#bd7346",
    path: "#ffe1a6",
    map: "#80634c",
    ink: "#183b70",
    highlight: "#ffcc72",
  },
  angkor: {
    stone: 0x52675f,
    edge: 0x387352,
    trim: 0xb79960,
    shade: 0x192e31,
    glow: 0xff9fba,
    haze: 0x0a3734,
    sunlight: 0xffe4bd,
    rim: 0x8affcd,
    lamp: 0xff7284,
    tile: "#52685f",
    path: "#b9c1a3",
    map: "#427460",
    ink: "#175547",
    highlight: "#ffdaae",
  },
  atlantis: {
    stone: 0x174675,
    edge: 0x28a99d,
    trim: 0xff996a,
    shade: 0x101f47,
    glow: 0x69fff4,
    haze: 0x081c49,
    sunlight: 0xc2e7ff,
    rim: 0x72cfff,
    lamp: 0x27f7ff,
    tile: "#235084",
    path: "#86cdd8",
    map: "#2a6689",
    ink: "#183477",
    highlight: "#81ffed",
  },
  training: {
    stone: 0x49607a,
    edge: 0x538e94,
    trim: 0xffce83,
    shade: 0x21394b,
    glow: 0x97ffdc,
    haze: 0x192739,
    sunlight: 0xffefd7,
    rim: 0xa9e7ff,
    lamp: 0x7affdf,
    tile: "#647a90",
    path: "#e6d6ba",
    map: "#506a78",
    ink: "#295369",
    highlight: "#ffe2a7",
  },
};

// The order follows the four pursuit roles throughout the game and the collection.
export const uniforms: Record<Temple, readonly string[]> = {
  qin: ["sentinel", "paper", "spirit", "beast"],
  inca: ["priest", "jaguar", "serpent", "watcher"],
  egypt: ["jackal", "mummy", "hawk", "scarab"],
  angkor: ["yaksha", "dancer", "naga", "lion"],
  atlantis: ["trident", "siren", "jellyfish", "crab"],
};
