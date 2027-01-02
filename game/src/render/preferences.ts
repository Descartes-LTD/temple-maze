/**
 * Local-only presentation preferences (volume, reduced motion, guard symbols).
 * Stored under a separate key from the campaign save and always best-effort:
 * private browsing or full storage must never block play.
 */
import { readVolumes, type VolumeSettings } from "./audioSettings";

const key = "temple-maze.preferences";
export const guardSymbols = { red: "▲", pink: "◆", blue: "●", orange: "■" } as const;
export class Preferences {
  motion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  symbols = false;
  musicVolume = 80;
  sfxVolume = 80;
  constructor() {
    try {
      const data = JSON.parse(localStorage.getItem(key) ?? "{}");
      if (typeof data.motion === "boolean") this.motion = data.motion;
      if (typeof data.symbols === "boolean") this.symbols = data.symbols;
      const volumes = readVolumes(data);
      this.musicVolume = volumes.musicVolume;
      this.sfxVolume = volumes.sfxVolume;
    } catch {
      /* Use defaults when storage is unavailable. */
    }
  }
  set(option: "musicVolume" | "sfxVolume", value: number): void;
  set(option: "motion" | "symbols", value: boolean): void;
  set(
    option: "musicVolume" | "sfxVolume" | "motion" | "symbols",
    value: number | boolean,
  ) {
    if (option === "musicVolume" || option === "sfxVolume") {
      if (typeof value !== "number") return;
      const volumes: VolumeSettings = { musicVolume: this.musicVolume, sfxVolume: this.sfxVolume };
      volumes[option] = Math.max(0, Math.min(100, Math.round(value)));
      this.musicVolume = volumes.musicVolume;
      this.sfxVolume = volumes.sfxVolume;
    } else if (option === "motion" || option === "symbols") {
      if (typeof value !== "boolean") return;
      this[option] = value;
    } else return;
    try {
      localStorage.setItem(key, JSON.stringify(this));
    } catch {
      /* Session only. */
    }
  }
}
