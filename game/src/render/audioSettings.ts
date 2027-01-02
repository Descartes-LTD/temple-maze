/** Pure volume parsing and gain helpers shared by preferences and audio. */
export type VolumeSettings = { musicVolume: number; sfxVolume: number };
export const DEFAULT_VOLUME = 80;

const isLevel = (value: unknown): value is number =>
  typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 100;

/**
 * Read independent music/SFX levels from stored preferences. The pre-split
 * single `volume` value migrates to both buses so existing players keep their
 * level after upgrading.
 */
export function readVolumes(data: unknown): VolumeSettings {
  const stored = (data && typeof data === "object" ? data : {}) as Record<string, unknown>;
  const legacy = isLevel(stored.volume) ? stored.volume : undefined;
  return {
    musicVolume: isLevel(stored.musicVolume) ? stored.musicVolume : (legacy ?? DEFAULT_VOLUME),
    sfxVolume: isLevel(stored.sfxVolume) ? stored.sfxVolume : (legacy ?? DEFAULT_VOLUME),
  };
}

/** 80 maps to the original full bus level; 0..100 clamps to 0..1.25. */
export function busGain(level: number): number {
  return Math.max(0, Math.min(100, level)) / 80;
}
