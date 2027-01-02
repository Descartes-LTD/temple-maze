/**
 * Web Audio soundscape synthesized in the browser (no audio files to ship).
 * Soundscape is created lazily on a user gesture, follows the current world's
 * score and spatializes cues relative to the player. The audio gate can be
 * toggled independently from gameplay; updates stop on pause/hidden docs.
 */
import { worldFor, type World } from "./themes";
import type { GameEngine } from "../../core/engine";
import type { Point } from "../../core/types";
import { position } from "../view";
import type { Cue, Signal } from "./signals";
import { busGain } from "../audioSettings";

export const audioKey = "temple-maze.audio";
export const sounds: Record<Cue, number[]> = {
  coin: [1175, 1760],
  gem: [784, 1175, 1568],
  supply: [494, 740, 988],
  key: [880, 1318, 1760, 2349],
  nearKey: [1046, 1568],
  relic: [587, 880, 1175, 1318, 1760],
  cast: [294, 587],
  hammer: [110, 58],
  alert: [233, 349],
  petrify: [622, 311, 155],
  break: [166, 82, 41],
  revive: [196, 294, 392],
  doll: [784, 523, 392, 262],
  escape: [392, 587, 784, 1175],
  cleared: [294, 370, 440, 587, 740, 880],
  failed: [294, 220, 146, 73],
};
const phrase = [
  0, 0, 294, 440, 0, 494, 0, 0, 659, 587, 0, 440, 0, 0, 330, 0, 294, 0, 247, 0, 220, 0, 0, 196, 0, 220, 294,
  0, 330, 0, 0, 0,
];

type Score = {
  melody: number[];
  bass: number;
  beat: number;
  pitch: number;
  wind: number;
  echo: number;
  voice: OscillatorType;
  length: number;
};
export const scores: Record<World, Score> = {
  qin: {
    melody: phrase,
    bass: 73.42,
    beat: 0.475,
    pitch: 1,
    wind: 358,
    echo: 0.21,
    voice: "triangle",
    length: 1.23,
  },
  inca: {
    melody: [
      392, 494, 0, 587, 659, 0, 784, 0, 659, 587, 0, 494, 440, 0, 392, 0, 330, 392, 0, 440, 587, 494, 0, 392,
    ],
    bass: 98,
    beat: 0.376,
    pitch: 1.12,
    wind: 650,
    echo: 0.32,
    voice: "sine",
    length: 0.81,
  },
  egypt: {
    melody: [220, 0, 233, 277, 0, 330, 0, 0, 349, 330, 0, 277, 233, 0, 220, 0, 165, 0, 0, 220, 0, 233, 0, 0],
    bass: 55,
    beat: 0.42,
    pitch: 0.84,
    wind: 224,
    echo: 0.14,
    voice: "triangle",
    length: 0.56,
  },
  angkor: {
    melody: [330, 0, 494, 0, 554, 659, 0, 494, 0, 370, 0, 0, 440, 0, 494, 0, 277, 330, 370, 0, 0, 277, 0, 0],
    bass: 82.41,
    beat: 0.51,
    pitch: 0.94,
    wind: 504,
    echo: 0.27,
    voice: "sine",
    length: 1.7,
  },
  atlantis: {
    melody: [262, 0, 0, 392, 0, 0, 494, 0, 659, 0, 0, 587, 0, 0, 330, 0, 247, 0, 294, 0, 0, 440, 0, 0],
    bass: 65.41,
    beat: 0.54,
    pitch: 1.19,
    wind: 175,
    echo: 0.39,
    voice: "sine",
    length: 2.14,
  },
  training: {
    melody: [294, 0, 370, 0, 0, 440, 0, 0, 494, 0, 0, 440, 370, 0, 0, 0],
    bass: 73.42,
    beat: 0.55,
    pitch: 1.06,
    wind: 290,
    echo: 0.11,
    voice: "sine",
    length: 0.78,
  },
};

export function readAudio() {
  try {
    return localStorage.getItem(audioKey) !== "off";
  } catch {
    return true;
  }
}

export class Soundscape {
  constructor(private preferences: { musicVolume: number; sfxVolume: number }) {}
  enabled = readAudio();
  private score = scores.qin;
  private context?: AudioContext;
  private bus?: GainNode;
  private musicBus?: GainNode;
  private sfxBus?: GainNode;
  private echo?: GainNode;
  private nextBeat = 0;
  private beat = 0;
  private lastStep = new Map<string, number>();
  private game?: GameEngine;
  private playing = false;
  private failed = false;

  private prepare() {
    const ctx = (this.context ??= new AudioContext());
    if (ctx.state === "suspended") void ctx.resume().catch(() => {});
    if (this.bus) return;
    const out = ctx.createGain();
    out.gain.value = 0.54;
    out.connect(ctx.destination);
    this.bus = out;
    const music = ctx.createGain(),
      sfx = ctx.createGain();
    music.gain.value = busGain(this.preferences.musicVolume);
    sfx.gain.value = busGain(this.preferences.sfxVolume);
    music.connect(out);
    sfx.connect(out);
    this.musicBus = music;
    this.sfxBus = sfx;
    const echo = ctx.createGain(),
      delay = ctx.createDelay();
    echo.gain.value = 0.18;
    delay.delayTime.value = this.score.echo;
    echo.connect(delay).connect(out);
    delay.connect(echo);
    this.echo = echo;
    // A low-passed air loop under the plucked strings. Fade both ends.
    const loop = ctx.createBuffer(1, ctx.sampleRate * 5, ctx.sampleRate);
    const data = loop.getChannelData(0);
    let random = 643;
    for (let i = 0; i < data.length; i++) {
      random = (Math.imul(1664525, random) + 1013904223) >>> 0;
      data[i] = (random / 2147483648 - 1) * Math.min(1, i / 400, (data.length - i) / 400);
    }
    const wind = ctx.createBufferSource(),
      low = ctx.createBiquadFilter(),
      gain = ctx.createGain();
    wind.buffer = loop;
    wind.loop = true;
    low.frequency.value = this.score.wind;
    gain.gain.value = 0.11;
    wind.connect(low).connect(gain).connect(music);
    wind.start();
    // Footstep deadlines are relative to this context's clock, which
    // restarts at zero on every resume.
    this.lastStep.clear();
    this.nextBeat = ctx.currentTime;
  }

  /** Apply changed preference levels to an already running context. */
  applyVolumes() {
    const ctx = this.context;
    if (!ctx) return;
    this.musicBus?.gain.setTargetAtTime(busGain(this.preferences.musicVolume), ctx.currentTime, 0.02);
    this.sfxBus?.gain.setTargetAtTime(busGain(this.preferences.sfxVolume), ctx.currentTime, 0.02);
  }

  toggle() {
    this.enabled = !this.enabled;
    try {
      localStorage.setItem(audioKey, this.enabled ? "on" : "off");
    } catch {
      /* session only */
    }
    if (!this.enabled) this.stop();
  }

  start(game: GameEngine) {
    const world = worldFor(game.level.theme);
    if (!this.enabled || this.failed || !world || document.hidden) {
      this.stop();
      return;
    }
    if (this.game !== game) {
      this.stop();
      this.game = game;
      this.score = scores[world];
      this.beat = 0;
    }
    try {
      this.prepare();
      this.playing = true;
    } catch {
      this.failed = true;
      this.stop();
    }
  }

  stop() {
    this.playing = false;
    const ctx = this.context,
      bus = this.bus;
    if (!ctx) return;
    bus?.gain.setTargetAtTime(0, ctx.currentTime, 0.014);
    this.context = undefined;
    this.bus = undefined;
    this.musicBus = undefined;
    this.sfxBus = undefined;
    this.echo = undefined;
    window.setTimeout(() => void ctx.close().catch(() => {}), 85);
  }

  private tone(
    frequency: number,
    at: number,
    duration: number,
    volume: number,
    type: OscillatorType = "sine",
    offset?: Point,
    fall = 1,
    channel: "music" | "sfx" = "sfx",
  ) {
    const ctx = this.context!;
    const bus = channel === "music" ? this.musicBus! : this.sfxBus!;
    const oscillator = ctx.createOscillator(),
      envelope = ctx.createGain();
    oscillator.frequency.setValueAtTime(frequency, at);
    oscillator.frequency.exponentialRampToValueAtTime(frequency * fall, at + duration);
    oscillator.type = type;
    envelope.gain.setValueAtTime(0.0001, at);
    envelope.gain.exponentialRampToValueAtTime(volume, at + 0.009);
    envelope.gain.exponentialRampToValueAtTime(0.0001, at + duration);
    oscillator.connect(envelope);
    if (offset) {
      const pan = ctx.createPanner();
      pan.panningModel = "equalpower";
      pan.distanceModel = "inverse";
      pan.refDistance = 2;
      pan.rolloffFactor = 0.72;
      pan.positionX.value = offset.x * 2;
      pan.positionY.value = -0.5;
      pan.positionZ.value = offset.y * 2;
      envelope.connect(pan).connect(bus);
    } else {
      envelope.connect(bus);
      // The shared echo send sits after the channel's volume, so muting a
      // channel also keeps its echoes silent.
      const send = ctx.createGain();
      send.gain.value =
        channel === "music" ? busGain(this.preferences.musicVolume) : busGain(this.preferences.sfxVolume);
      envelope.connect(send).connect(this.echo!);
    }
    oscillator.start(at);
    oscillator.stop(at + duration + 0.01);
  }

  cue(event: Signal, game: GameEngine) {
    if (!this.playing || !this.context || this.game !== game) return;
    const { cue, at } = event;
    const hero = position(game.player);
    const local = event.guard || cue === "nearKey" ? { x: at.x - hero.x, y: at.y - hero.y } : undefined;
    const heavy = cue === "hammer" || cue === "break";
    const bell = cue === "coin" || cue === "gem";
    sounds[cue].forEach((note, i) => {
      const f = note * this.score.pitch;
      const time =
        this.context!.currentTime + (i * (heavy ? 0.032 : bell ? 0.046 : 0.113) * this.score.beat) / 0.475;
      this.tone(
        f,
        time,
        heavy ? 0.24 : bell ? 0.2 : 0.58,
        bell ? 0.066 : heavy ? 0.3 : 0.16,
        heavy || cue === "alert" ? "triangle" : "sine",
        local,
        heavy ? 0.27 : 1,
      );
      if (!heavy) this.tone(f * 2.008, time, 0.19, 0.024, this.score.voice, local);
    });
    if (cue === "failed" || cue === "cleared") {
      this.playing = false;
      const ctx = this.context;
      window.setTimeout(() => {
        if (this.context === ctx) this.stop();
      }, 1480);
    }
  }

  update(game: GameEngine) {
    if (!this.context || !this.playing || this.game !== game) return;
    const now = this.context.currentTime,
      hero = position(game.player);
    const qin = game.level.theme === "qin";
    if (qin && game.player.moveDir) {
      const nextStep = this.lastStep.get("player") ?? 0;
      if (now >= nextStep) {
        this.lastStep.set("player", now + 0.27);
        this.tone(88, now, 0.075, 0.04, "triangle", undefined, 0.62);
        this.tone(760, now + 0.012, 0.03, 0.011);
      }
    }
    let hunt = false;
    for (const h of game.guardians) {
      if (h.condition !== "normal") continue;
      if (h.behavior === "hunt") hunt = true;
      const p = position(h),
        offset = { x: p.x - hero.x, y: p.y - hero.y };
      if (!h.moveDir || Math.hypot(offset.x, offset.y) > 8 || now < (this.lastStep.get(h.id) ?? 0)) continue;
      this.lastStep.set(h.id, now + (game.finalFrenzy ? 0.35 : h.behavior === "hunt" ? 0.43 : 0.66));
      const f = { red: 112, pink: 216, blue: 171, orange: 89 }[h.id] * this.score.pitch;
      this.tone(f, now, 0.18, 0.19, "triangle", offset, 0.44);
      this.tone(f * 3.02, now, 0.083, 0.045, "sine", offset);
    }
    if (this.nextBeat < now) this.nextBeat = now;
    while (this.nextBeat < now + 0.1) {
      const i = this.beat++,
        at = this.nextBeat;
      const { melody, bass, voice, length, beat } = this.score;
      const f = melody[i % melody.length];
      if (i % 8 === 0)
        this.tone(i % 16 ? (bass * 4) / 3 : bass, at, beat * 8, 0.092, "sine", undefined, 1, "music");
      if (f) {
        this.tone(f, at, length, 0.052, voice, undefined, 1, "music");
        this.tone(f * 2.003, at, 0.48, 0.02, "sine", undefined, 1, "music");
        if (game.level.theme === "angkor")
          this.tone(f * 3.17, at, 1.37, 0.016, "sine", undefined, 1, "music");
        if (game.level.theme === "atlantis")
          this.tone(f / 2, at + 0.1, 1.65, 0.039, "sine", undefined, 1.021, "music");
      }
      if (qin) {
        // War-drum pulse and a distant bronze bell under the plucked phrase.
        if (i % 16 === 4) this.tone(bass * 0.5, at, 0.36, 0.11, "sine", undefined, 0.7, "music");
        if (i % 16 === 12)
          this.tone(bass * 0.75, at + beat * 0.25, 0.22, 0.08, "triangle", undefined, 0.58, "music");
        if (i % 32 === 0) this.tone(bass * 3, at, 1.6, 0.03, "sine", undefined, 0.995, "music");
        if (f && i % 4 === 2)
          this.tone(f * 3.01, at + beat * 0.5, 0.38, 0.014, "triangle", undefined, 0.9, "music");
      }
      if (hunt || game.finalFrenzy) {
        this.tone(
          i % 2 ? bass * 2 : bass * 1.27,
          at,
          0.26,
          i % 2 ? 0.074 : 0.18,
          "sine",
          undefined,
          0.45,
          "music",
        );
        if (game.finalFrenzy)
          this.tone(bass * (i % 4 ? 6 : 8), at + beat * 0.28, 0.18, 0.052, "triangle", undefined, 1, "music");
      }
      this.nextBeat += beat * (game.finalFrenzy ? 0.59 : hunt ? 0.77 : 1);
    }
  }
}
