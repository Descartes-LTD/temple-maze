import { describe, expect, it } from "vitest";
import { Campaign } from "../src/core/campaign";
import { SAVE_KEY, SaveStore, unlocked } from "../src/core/save";
import { defaultProgress, getChallengeBestScore, getLevelRecord, progressKey } from "../src/core/progress";
import { campaignLevel, temples } from "../src/data/levels/campaign";
import { validateLevel } from "../src/core/level";
import type { RunResult } from "../src/core/types";

function setup() {
  const raw = new Map<string, string>();
  const backend = {
    getItem: (key: string) => raw.get(key) ?? null,
    setItem: (key: string, value: string) => raw.set(key, value),
  };
  const load = () => new Campaign(new SaveStore(backend));
  return { raw, load, c: load() };
}
const stack = { type: "trap", grade: 0, count: 3 } as const;
function finish(c: Campaign, values: Partial<RunResult> = {}): RunResult {
  const { mode, temple, active } = c.data;
  return {
    status: "cleared",
    difficulty: mode,
    levelId: temple,
    seed: active!.seed,
    stars: 1,
    border: "silver",
    score: 501,
    challengeScore: 501,
    elapsedSeconds: 10,
    coinScore: 501,
    gemScore: 0,
    shatterScore: 0,
    relicScore: 0,
    timeBonus: 0,
    noDamageBonus: 0,
    remainingItems: [stack],
    usedDoll: true,
    killBeforeFrenzy: false,
    carriedKeyAtStart: false,
    keyHeld: true,
    keyConsumed: false,
    keyFoundThisRun: true,
    relicObtainedBeforeRun: false,
    relicAcquiredThisRun: false,
    training: false,
    ...values,
  };
}
function clearAll(c: Campaign) {
  for (const id of temples) {
    expect(c.select("normal", id)).toBe(true);
    c.start(31);
    c.settle(c.data.active!, finish(c));
  }
}
describe("campaign", () => {
  it("keeps fixed layouts across difficulties and generates all five challenge tiers", () => {
    for (const id of temples) {
      expect(campaignLevel(id, "normal", 12).grid).toEqual(campaignLevel(id, "hard", 45).grid);
      for (const seed of [0, 31, 111]) {
        const l = campaignLevel(id, "challenge", seed);
        expect(validateLevel(l).ok).toBe(true);
        expect(l.grid).toHaveLength(43);
      }
    }
  });
  it("unlocks in order, credits an expedition once and loses only carried items on failure", () => {
    const { c, load } = setup();
    expect(c.select("normal", "inca")).toBe(false);
    expect(c.select("hard", "qin")).toBe(false);
    c.start(11);
    const run = c.data.active!;
    const result = finish(c);
    expect(c.settle(run, result)).toBe(true);
    expect(c.settle(run, result)).toBe(false);
    expect(c.data.locker).toEqual([stack]);
    expect(unlocked(c.data.progress, "normal", "inca")).toBe(true);
    c.transfer("locker", 0);
    const g = c.start(11);
    expect(c.settle(run, result)).toBe(false);
    expect(g.carriedKeyAtStart).toBe(true);
    expect(g.inventory[0].count).toBe(1);
    expect(c.select("normal", "inca")).toBe(false);
    expect(c.transfer("locker", 0)).toBe(false);
    c.settle(
      c.data.active!,
      finish(c, { status: "failed", carriedKeyAtStart: true, keyConsumed: true, relicAcquiredThisRun: true }),
    );
    const s = load().data;
    expect(s.locker[0].count).toBe(2);
    expect(s.pack).toEqual([]);
    expect(getLevelRecord(s.progress, "normal", "qin")).toMatchObject({
      bestScore: 501,
      border: "silver",
      keyStored: false,
      relicObtained: false,
    });
  });
  it("combines locker and loadout, enforces grade caps and returns items on destination change", () => {
    const { c } = setup();
    c.start();
    c.settle(c.data.active!, finish(c));
    c.transfer("locker", 0);
    expect(c.craft(stack)).toBe(true);
    expect(c.data.pack).toEqual([]);
    expect(c.data.locker).toEqual([{ ...stack, grade: 1, count: 1 }]);
    c.data.locker.push({ ...stack, grade: 1 }, { ...stack, grade: 2 });
    expect(c.craft(c.data.locker[1])).toBe(false);
    expect(c.transfer("locker", 2)).toBe(false);
    c.transfer("locker", 0);
    c.select("normal", "inca");
    expect(c.data.pack).toHaveLength(0);
    expect(c.craft({ ...stack, grade: 1 })).toBe(true);
  });
  it("keeps challenge records by theme and seed, and keys and relics by mode", () => {
    const { c, load } = setup();
    clearAll(c);
    expect(c.select("challenge", "qin")).toBe(true);
    c.data.locker.push({ type: "phase", grade: 1, count: 1 }, { type: "speed", grade: 0, count: 1 });
    c.transfer("locker", 0);
    c.transfer("locker", c.data.locker.length - 1);
    expect(c.transfer("locker", c.data.locker.length - 1)).toBe(false);
    expect(c.start(31).keyHeld).toBe(false);
    c.settle(c.data.active!, finish(c, { relicAcquiredThisRun: true, keyHeld: false }));
    expect(c.start(42).relicAlreadyObtained).toBe(true);
    c.settle(c.data.active!, finish(c, { score: 1099 }));
    c.start(31);
    c.settle(c.data.active!, finish(c, { status: "failed", score: 2000 }));
    const p = load().data.progress;
    expect(getChallengeBestScore(p, "qin", 31)).toBe(501);
    expect(getChallengeBestScore(p, "qin", 42)).toBe(1099);
    expect(getChallengeBestScore(p, "inca", 31)).toBeUndefined();
    expect(getLevelRecord(p, "hard", "qin").relicObtained).toBe(false);
    expect(getLevelRecord(p, "normal", "qin").keyStored).toBe(true);
    expect(Object.values(c.data.bestEquipment)[0].items.length).toBe(2);
  });
  it("reconstructs motion, discard and casts from a checkpoint, without duplicating supplies", () => {
    const { c, load } = setup();
    c.start();
    c.settle(c.data.active!, finish(c));
    c.transfer("locker", 0);
    c.transfer("locker", 0);
    const game = c.start(77);
    c.input(game, ["drop", 0]);
    c.input(game, ["cast", 0, null]);
    c.input(game, ["press", "up"]);
    game.tick(0.75);
    c.input(game, ["release", "up"]);
    game.tick(0.1);
    c.checkpoint(game, true);
    const next = load();
    const restored = next.restore();
    expect(restored.player).toEqual(game.player);
    expect(restored.traps).toEqual(game.traps);
    expect(restored.inventory).toEqual(game.inventory);
    expect(restored.guardians).toEqual(game.guardians);
    expect(restored.coins).toEqual(game.coins);
    next.abandon(restored);
    expect(load().data.locker[0].count).toBe(1);
    expect(load().data.active).toBeNull();
  });
  it("returns the initial loadout after a rules change without dropping history", () => {
    const { c, load } = setup();
    c.start(7);
    c.settle(c.data.active!, finish(c));
    c.transfer("locker", 0);
    c.data.progress.challengeScores["0.6:qin:31"] = 7800;
    c.start(31);
    c.data.active!.rules = "0.6";
    c.store.write();
    const next = load();
    expect(() => next.restore()).toThrow("Incompatible checkpoint");
    next.cancelInvalidCheckpoint();
    const saved = load().data;
    expect(saved.active).toBeNull();
    expect(saved.pack).toEqual([{ ...stack, count: 1 }]);
    expect(saved.locker).toEqual([{ ...stack, count: 2 }]);
    expect(saved.progress).toEqual(c.data.progress);
    expect(getChallengeBestScore(saved.progress, "qin", 31)).toBeUndefined();
  });

  it("migrates v2, backs up malformed saves and preserves future versions", () => {
    const { raw, load } = setup();
    const p = defaultProgress();
    p.records[progressKey("normal", "qin")] = { ...getLevelRecord(p, "normal", "qin"), bestStars: 2 };
    raw.set(SAVE_KEY, JSON.stringify(p));
    expect(load().workshopOpen).toBe(true);
    expect(JSON.parse(raw.get(SAVE_KEY)!).version).toBe(3);
    raw.set(SAVE_KEY, "broken");
    const recovered = load();
    expect(recovered.store.warning).toBe("recovered");
    expect(recovered.workshopOpen).toBe(true);
    expect([...raw.values()]).toContain("broken");
    raw.set(SAVE_KEY, '{"version":4}');
    const future = load();
    future.store.write();
    expect(raw.get(SAVE_KEY)).toBe('{"version":4}');
  });
  it("salvages the pack and history if only a checkpoint is corrupt", () => {
    const { c, raw, load } = setup();
    c.start(1);
    c.settle(c.data.active!, finish(c));
    c.transfer("locker", 0);
    c.start(2);
    raw.set(
      SAVE_KEY,
      JSON.stringify({ ...c.data, active: { ...c.data.active, commands: [[0, ["unknown"]]] } }),
    );
    const next = load();
    expect(next.store.warning).toBe("recovered");
    expect(next.data.active).toBeNull();
    expect(next.data.pack).toEqual(c.data.active!.items);
    expect(next.data.locker).toEqual(c.data.locker);
    expect(next.data.progress).toEqual(c.data.progress);
    expect(load().data).toEqual(next.data);
  });
  it("keeps malformed input when no mirror can be used and tolerates mirror quota failures", () => {
    const raw = new Map([[SAVE_KEY, "broken"]]);
    const backend = {
      getItem: (key: string) => raw.get(key) ?? null,
      setItem: (key: string, v: string) => {
        if (key.endsWith(".last-good")) throw Error("quota");
        raw.set(key, v);
      },
    };
    const store = new SaveStore(backend);
    expect(store.warning).toBe("restored");
    expect([...raw.values()]).toContain("broken");
    store.data.language = "zh-CN";
    store.write();
    expect(new SaveStore(backend).data.language).toBe("zh-CN");
  });
  it("protects an existing v3 save and restores progress in memory when backup storage is full", () => {
    const { raw, c, load } = setup();
    c.start(1);
    c.settle(c.data.active!, finish(c));
    raw.delete(SAVE_KEY + ".last-good");
    load();
    expect(raw.get(SAVE_KEY + ".last-good")).toBe(raw.get(SAVE_KEY));
    for (const damaged of ["broken", JSON.stringify({ ...c.data, active: { commands: "bad" } })]) {
      raw.set(SAVE_KEY, damaged);
      const store = new SaveStore({
        getItem: (key) => raw.get(key) ?? null,
        setItem: () => {
          throw Error("quota");
        },
      });
      expect(store.warning).toBe("temporary");
      expect(store.data.progress).toEqual(c.data.progress);
      expect(store.data.active).toBeNull();
      expect(raw.get(SAVE_KEY)).toBe(damaged);
    }
  });

  it("detects a stale tab and survives a disabled storage backend", () => {
    const { c, load } = setup();
    const other = load();
    c.start(11);
    other.start(22);
    expect(other.store.warning).toBe("changed");
    expect(load().data.active?.seed).toBe(11);
    expect(
      new SaveStore({
        getItem() {
          throw Error();
        },
        setItem() {},
      }).warning,
    ).toBe("temporary");
  });
});
