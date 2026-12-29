import { GRADE_STACK_LIMITS, getStackLimit } from "./config";
import type { ItemGrade, ItemStack, ItemType } from "./types";

export function cloneStacks(stacks: readonly ItemStack[]): ItemStack[] {
  return stacks.map((stack) => ({ type: stack.type, grade: stack.grade, count: stack.count }));
}

export interface AddItemResult {
  ok: boolean;
  stacks: ItemStack[];
}

/**
 * Adds an incoming stack. Existing stacks of the same type/grade are filled
 * first; remaining items go to empty slots. Adding is all-or-nothing: if the
 * incoming stack cannot fit completely in the current slots, the original
 * inventory is returned with ok:false.
 */
export function addItem(
  stacks: readonly ItemStack[],
  incoming: ItemStack,
  maxSlots: number,
): AddItemResult {
  const original = cloneStacks(stacks);
  if (incoming.count <= 0) return { ok: true, stacks: original };
  const limit = getStackLimit(incoming.grade);
  const next = cloneStacks(stacks);
  let remaining = incoming.count;

  // 1) fill partial stacks of the same type + grade
  for (const stack of next) {
    if (remaining <= 0) break;
    if (stack.type !== incoming.type || stack.grade !== incoming.grade) continue;
    const space = limit - stack.count;
    if (space <= 0) continue;
    const add = Math.min(space, remaining);
    stack.count += add;
    remaining -= add;
  }

  // 2) use empty slots
  while (remaining > 0 && next.length < maxSlots) {
    const add = Math.min(limit, remaining);
    next.push({ type: incoming.type, grade: incoming.grade, count: add });
    remaining -= add;
  }

  if (remaining > 0) return { ok: false, stacks: original };
  return { ok: true, stacks: next };
}

/** Adds a stack when the slot limit is unlimited (storage). */
export function addItemUnlimited(stacks: readonly ItemStack[], incoming: ItemStack): AddItemResult {
  return addItem(stacks, incoming, Number.POSITIVE_INFINITY);
}

export function removeOneAt(stacks: readonly ItemStack[], slotIndex: number): ItemStack[] {
  const next = cloneStacks(stacks);
  const stack = next[slotIndex];
  if (!stack) return next;
  stack.count -= 1;
  if (stack.count <= 0) next.splice(slotIndex, 1);
  return next;
}

/** Removes `count` items of a given type/grade across stacks. Returns null if unavailable. */
export function removeItems(
  stacks: readonly ItemStack[],
  type: ItemType,
  grade: ItemGrade,
  count: number,
): ItemStack[] | null {
  if (count <= 0) return cloneStacks(stacks);
  const next = cloneStacks(stacks);
  let remaining = count;
  for (let i = next.length - 1; i >= 0 && remaining > 0; i -= 1) {
    const stack = next[i] as ItemStack;
    if (stack.type !== type || stack.grade !== grade) continue;
    const take = Math.min(stack.count, remaining);
    stack.count -= take;
    remaining -= take;
    if (stack.count <= 0) next.splice(i, 1);
  }
  if (remaining > 0) return null;
  return next;
}

export interface SynthesizeResult {
  ok: boolean;
  stacks: ItemStack[];
  error?: "not-upgradable" | "grade-cap" | "not-enough-materials" | "no-space";
}

/**
 * 3 same-type / same-grade items -> 1 item of the next grade.
 * maxOutputGrade is the level/difficulty cap; maxSlots is normally unlimited
 * for storage, but can be the loadout limit in tests/UI.
 */
export function synthesize(
  stacks: readonly ItemStack[],
  type: ItemType,
  grade: ItemGrade,
  maxOutputGrade: number,
  maxSlots = Number.POSITIVE_INFINITY,
): SynthesizeResult {
  const original = cloneStacks(stacks);
  if (grade >= 4) return { ok: false, stacks: original, error: "not-upgradable" };
  const outputGrade = (grade + 1) as ItemGrade;
  if (outputGrade > maxOutputGrade) return { ok: false, stacks: original, error: "grade-cap" };

  const afterRemoval = removeItems(original, type, grade, 3);
  if (!afterRemoval) return { ok: false, stacks: original, error: "not-enough-materials" };

  const addition = addItem(afterRemoval, { type, grade: outputGrade, count: 1 }, maxSlots);
  if (!addition.ok) return { ok: false, stacks: original, error: "no-space" };
  return { ok: true, stacks: addition.stacks };
}

export function countItems(stacks: readonly ItemStack[], type: ItemType, grade: ItemGrade): number {
  return stacks.reduce(
    (total, stack) => (stack.type === type && stack.grade === grade ? total + stack.count : total),
    0,
  );
}

export function totalItemCount(stacks: readonly ItemStack[]): number {
  return stacks.reduce((total, stack) => total + stack.count, 0);
}

export { GRADE_STACK_LIMITS };
