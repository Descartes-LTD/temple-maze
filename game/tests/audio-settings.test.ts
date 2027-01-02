import { describe, expect, it } from "vitest";
import { busGain, DEFAULT_VOLUME, readVolumes } from "../src/render/audioSettings";

describe("audio volume settings", () => {
  it("migrates the legacy single master volume to both buses", () => {
    expect(readVolumes({ volume: 55 })).toEqual({ musicVolume: 55, sfxVolume: 55 });
  });

  it("keeps independent levels and ignores invalid values", () => {
    expect(readVolumes({ musicVolume: 20, sfxVolume: 90 })).toEqual({ musicVolume: 20, sfxVolume: 90 });
    expect(readVolumes({ volume: 55, musicVolume: 20 })).toEqual({ musicVolume: 20, sfxVolume: 55 });
    expect(readVolumes({ musicVolume: 200, sfxVolume: -1, volume: 70 })).toEqual({
      musicVolume: 70,
      sfxVolume: 70,
    });
    expect(readVolumes(null)).toEqual({ musicVolume: DEFAULT_VOLUME, sfxVolume: DEFAULT_VOLUME });
  });

  it("maps 80 to the original bus level and clamps the range", () => {
    expect(busGain(80)).toBeCloseTo(1);
    expect(busGain(0)).toBe(0);
    expect(busGain(100)).toBeCloseTo(1.25);
    expect(busGain(200)).toBeCloseTo(1.25);
  });
});
