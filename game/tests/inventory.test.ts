import { describe, expect, it } from "vitest";
import {
  addItem,
  countItems,
  removeItems,
  removeOneAt,
  synthesize,
} from "../src/core/inventory";
import type { ItemStack } from "../src/core/types";

describe("inventory stacking and synthesis", () => {
  it("stacks same type/grade up to the grade limit, then uses an empty slot", () => {
    const first = addItem([], { type: "phase", grade: 0, count: 6 }, 5);
    expect(first.ok).toBe(true);
    expect(first.stacks).toEqual([{ type: "phase", grade: 0, count: 6 }]);

    const second = addItem(first.stacks, { type: "phase", grade: 0, count: 1 }, 5);
    expect(second.ok).toBe(true);
    expect(second.stacks).toEqual([
      { type: "phase", grade: 0, count: 6 },
      { type: "phase", grade: 0, count: 1 },
    ]);
  });

  it("is all-or-nothing when there is no space", () => {
    const full: ItemStack[] = [{ type: "trap", grade: 1, count: 4 }];
    const result = addItem(full, { type: "smoke", grade: 0, count: 1 }, 1);
    expect(result.ok).toBe(false);
    expect(result.stacks).toEqual(full);
  });

  it("does not merge different grades or different types", () => {
    const stacks: ItemStack[] = [{ type: "phase", grade: 0, count: 2 }];
    const result = addItem(stacks, { type: "phase", grade: 1, count: 1 }, 2);
    expect(result.ok).toBe(true);
    expect(result.stacks).toHaveLength(2);
  });

  it("synthesizes 3 same-type/same-grade items into one next grade", () => {
    const result = synthesize(
      [{ type: "petrify", grade: 0, count: 3 }],
      "petrify",
      0,
      4,
      5,
    );
    expect(result.ok).toBe(true);
    expect(result.stacks).toEqual([{ type: "petrify", grade: 1, count: 1 }]);
  });

  it("enforces the output grade cap", () => {
    const stacks: ItemStack[] = [{ type: "petrify", grade: 0, count: 3 }];
    const result = synthesize(stacks, "petrify", 0, 0, 5);
    expect(result.ok).toBe(false);
    expect(result.error).toBe("grade-cap");
    expect(result.stacks).toEqual(stacks);
  });

  it("needs materials across multiple stacks when a stack limit is low", () => {
    const stacks: ItemStack[] = [
      { type: "phase", grade: 3, count: 2 },
      { type: "phase", grade: 3, count: 1 },
    ];
    const result = synthesize(stacks, "phase", 3, 4, 5);
    expect(result.ok).toBe(true);
    expect(result.stacks).toEqual([{ type: "phase", grade: 4, count: 1 }]);
  });

  it("removes individual items and removes empty stacks", () => {
    const start: ItemStack[] = [
      { type: "speed", grade: 2, count: 1 },
      { type: "speed", grade: 2, count: 2 },
    ];
    const afterOne = removeOneAt(start, 0);
    expect(afterOne).toEqual([{ type: "speed", grade: 2, count: 2 }]);
  });

  it("counts and removes items for crafting checks", () => {
    const stacks: ItemStack[] = [
      { type: "smoke", grade: 1, count: 2 },
      { type: "smoke", grade: 1, count: 1 },
    ];
    expect(countItems(stacks, "smoke", 1)).toBe(3);
    const remaining = removeItems(stacks, "smoke", 1, 3);
    expect(remaining).toEqual([]);
    expect(removeItems(stacks, "smoke", 1, 4)).toBeNull();
  });
});
