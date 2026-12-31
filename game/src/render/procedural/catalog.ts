import { worlds } from "./themes";
import { manifest } from "../assets";
import { sounds } from "./audio";
import { atlasSize } from "./material";
import type { AssetManifestEntry } from "../../core/level";

const original = (id: string, kind: AssetManifestEntry["kind"], theme = "shared"): AssetManifestEntry => ({
  id,
  kind,
  path: "procedural:" + id,
  theme,
  source: "procedural",
  version: kind === "ui" ? "7.0" : "6.0",
  license: "Relic Vigil original",
});

export const catalog = {
  version: manifest.version,
  entries: [
    ...manifest.entries,
    ...["bloom", "contact"].map((name) => original("vfx_shared_" + name, "vfx")),
    original("ui_shared_app_icon", "ui"),
    original("ui_shared_relic_slot", "ui"),
    original("vfx_atlantis_caustics", "vfx", "atlantis"),
    ...worlds.flatMap((theme) => [
      ...["brick", "floor"].map((name) => ({
        ...original(`env_${theme}_texture_${name}`, "environment", theme),
        size: atlasSize,
      })),
      original(`vfx_${theme}_dust`, "vfx", theme),
      ...["wind", "theme", "pursuit", "frenzy", "steps", ...Object.keys(sounds)].map((name) =>
        original(`audio_${theme}_${name.replace("nearKey", "near_key")}`, "audio", theme),
      ),
      original(`ui_${theme}_${theme === "training" ? "court" : "palace"}`, "ui", theme),
      original(`ui_${theme}_hud`, "ui", theme),
      ...(theme === "training" ? [] : [original(`ui_${theme}_relic`, "ui", theme)]),
    ]),
    {
      id: "ui_temple_serif",
      kind: "font",
      theme: "shared",
      path: "/fonts/temple-serif.woff2",
      version: "Noto Serif SC v36 700 subset",
      license: "SIL OFL 1.1",
      source: "licensed",
      author: "Adobe / Google",
      origin: "https://fonts.google.com/noto/specimen/Noto+Serif+SC",
      notice: "/fonts/OFL.txt",
      subset: "scripts/font-subset.py",
      date: "2026-12-30",
    },
  ],
} as const;
