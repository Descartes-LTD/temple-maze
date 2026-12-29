import { describe, expect, it } from "vitest";
import {
  applyRunResult,
  defaultProgress,
  getChallengeBestScore,
  getLevelRecord,
  getRunStartState,
  markTrainingCompleted,
} from "../src/core/progress";
import type { RunResult } from "../src/core/types";

function makeResult(overrides: Partial<RunResult> = {}): RunResult {
  return {
    status: "cleared",
    difficulty: "normal",
    levelId: "L1",
    seed: 1,
    stars: 2,
    border: "silver",
    score: 1500,
    challengeScore: 1500,
    elapsedSeconds: 50,
    coinScore: 500,
    gemScore: 0,
    shatterScore: 0,
    relicScore: 0,
    timeBonus: 0,
    noDamageBonus: 0,
    remainingItems: [],
    usedDoll: false,
    killBeforeFrenzy: true,
    carriedKeyAtStart: false,
    keyHeld: true,
    keyConsumed: false,
    keyFoundThisRun: true,
    relicObtainedBeforeRun: false,
    relicAcquiredThisRun: false,
    training: false,
    ...overrides,
  };
}

describe("progression rules", () => {
  it("stores a key after a successful clear without a relic, producing silver border and carrying key", () => {
    const after = applyRunResult(
      defaultProgress(),
      "normal",
      "L1",
      makeResult({ stars: 2, keyHeld: true, keyFoundThisRun: true }),
    );
    const record = getLevelRecord(after, "normal", "L1");
    expect(record.keyStored).toBe(true);
    expect(record.relicObtained).toBe(false);
    expect(record.border).toBe("silver");
    expect(record.bestStars).toBe(2);
    expect(record.bestScore).toBe(1500);
    expect(getRunStartState(after, "normal", "L1")).toEqual({
      carriedKey: true,
      relicAlreadyObtained: false,
    });
  });

  it("consumes a carried key into a relic and upgrades the border to gold", () => {
    const withKey = applyRunResult(defaultProgress(), "normal", "L1", makeResult());
    const withRelic = applyRunResult(
      withKey,
      "normal",
      "L1",
      makeResult({
        stars: 3,
        keyHeld: false,
        keyConsumed: true,
        keyFoundThisRun: false,
        carriedKeyAtStart: true,
        relicAcquiredThisRun: true,
        score: 4000,
      }),
    );
    const record = getLevelRecord(withRelic, "normal", "L1");
    expect(record.relicObtained).toBe(true);
    expect(record.keyStored).toBe(false);
    expect(record.border).toBe("gold");
    expect(record.bestStars).toBe(3);
    expect(getRunStartState(withRelic, "normal", "L1")).toEqual({
      carriedKey: false,
      relicAlreadyObtained: true,
    });
  });

  it("loses a key/relic newly obtained in a failed run but preserves a carried key if unused", () => {
    const withKey = applyRunResult(defaultProgress(), "normal", "L1", makeResult());

    const failedFoundKey = applyRunResult(
      withKey,
      "normal",
      "L1",
      makeResult({
        status: "failed",
        stars: 0,
        carriedKeyAtStart: true,
        keyHeld: true,
        keyConsumed: false,
        relicAcquiredThisRun: false,
      }),
    );
    expect(getLevelRecord(failedFoundKey, "normal", "L1").keyStored).toBe(true);
    expect(getLevelRecord(failedFoundKey, "normal", "L1").border).toBe("silver");
    expect(getLevelRecord(failedFoundKey, "normal", "L1").bestStars).toBe(2);

    const failedUsedKey = applyRunResult(
      withKey,
      "normal",
      "L1",
      makeResult({
        status: "failed",
        stars: 0,
        carriedKeyAtStart: true,
        keyHeld: false,
        keyConsumed: true,
        relicAcquiredThisRun: true,
      }),
    );
    expect(getLevelRecord(failedUsedKey, "normal", "L1").keyStored).toBe(false);
    expect(getLevelRecord(failedUsedKey, "normal", "L1").relicObtained).toBe(false);
    expect(getLevelRecord(failedUsedKey, "normal", "L1").border).toBe("silver");
    expect(getLevelRecord(failedUsedKey, "normal", "L1").bestStars).toBe(2);
    const replay = applyRunResult(failedUsedKey, "normal", "L1",
      makeResult({ keyHeld: false, keyFoundThisRun: false }));
    expect(getLevelRecord(replay, "normal", "L1")).toMatchObject({ keyStored: false, border: "silver" });
  });

  it("discards a key found in a failed run when no key was carried in", () => {
    const failed = applyRunResult(
      defaultProgress(),
      "hard",
      "L3",
      makeResult({
        status: "failed",
        difficulty: "hard",
        levelId: "L3",
        stars: 0,
        carriedKeyAtStart: false,
        keyHeld: true,
        keyFoundThisRun: true,
        keyConsumed: false,
      }),
    );
    const record = getLevelRecord(failed, "hard", "L3");
    expect(record.keyStored).toBe(false);
    expect(record.bestStars).toBe(0);
    expect(record.border).toBe("none");
  });

  it("challenge failures grant no stars and replays only improve records", () => {
    const first = applyRunResult(
      defaultProgress(),
      "challenge",
      "L1",
      makeResult({ difficulty: "challenge", stars: 3, score: 5000 }),
    );
    const lowerReplay = applyRunResult(
      first,
      "challenge",
      "L1",
      makeResult({ difficulty: "challenge", stars: 1, score: 3000 }),
    );
    const record = getLevelRecord(lowerReplay, "challenge", "L1");
    expect(record.bestStars).toBe(3);
    expect(getChallengeBestScore(lowerReplay, "L1", 1)).toBe(5000);

    const failed = applyRunResult(
      lowerReplay,
      "challenge",
      "L1",
      makeResult({
        difficulty: "challenge",
        status: "failed",
        stars: 0,
        score: 99999,
      }),
    );
    const failedRecord = getLevelRecord(failed, "challenge", "L1");
    expect(failedRecord.bestStars).toBe(3);
    expect(getChallengeBestScore(failed, "L1", 1)).toBe(5000);
  });

  it("separates challenge scores by seed and map while keeping earned stars", () => {
    const first = applyRunResult(defaultProgress(), "challenge", "L1",
      makeResult({ difficulty: "challenge", seed: 0, stars: 3, score: 7000 }));
    const second = applyRunResult(first, "challenge", "L1",
      makeResult({ difficulty: "challenge", seed: 42, stars: 1, score: 2000 }));
    expect(getChallengeBestScore(second, "L1", 0)).toBe(7000);
    expect(getChallengeBestScore(second, "L1", 42)).toBe(2000);
    expect(getChallengeBestScore(second, "L2", 42)).toBeUndefined();
    expect(getLevelRecord(second, "challenge", "L1").bestStars).toBe(3);
    expect(getLevelRecord(second, "challenge", "L1").bestScore).toBe(0);
  });

  it("training runs never change progression", () => {
    const progress = defaultProgress();
    const after = applyRunResult(
      progress,
      "normal",
      "L1",
      makeResult({ training: true, stars: 3, score: 9999 }),
      { training: true },
    );
    expect(after).toEqual(progress);
    expect(after.records).toEqual({});
  });

  it("tracks training completion separately", () => {
    const progress = defaultProgress();
    const after = markTrainingCompleted(progress, 2);
    expect(after.trainingCompleted[2]).toBe(true);
    expect(progress.trainingCompleted[2]).toBe(false);
    expect(after.records).toEqual({});
  });

  it("keeps records independent per difficulty", () => {
    const afterNormal = applyRunResult(defaultProgress(), "normal", "L1", makeResult({ stars: 2 }));
    const afterHard = applyRunResult(
      afterNormal,
      "hard",
      "L1",
      makeResult({ difficulty: "hard", stars: 1 }),
    );
    expect(getLevelRecord(afterHard, "normal", "L1").bestStars).toBe(2);
    expect(getLevelRecord(afterHard, "hard", "L1").bestStars).toBe(1);
  });
});
