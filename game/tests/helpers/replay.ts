import type { GameEngine } from "../../src/core/engine";
import type { Direction } from "../../src/core/types";

export const REPLAY_SEED = 1;
export type ReplayEnding = "cleared" | "failed";

// Rules 0.8, debug-arena-01, normal, empty loadout, 60 Hz. These are input
// macros, not positions. Every pickup and guard decision runs in the engine.
// A direction holds for 24 steps then releases for 3. Digits use an item
// immediately. E swings the hammer and waits for its 21-step action lock.
const collection =
  "DDDDLLLLLLLLUUUURRRRDDDUUURRRRUUUULLLLUUUURRRRDDDDRRRRUUUULLLLUUUULLLLDD" +
  "DDLLLLDDDDRRRLLL2EDDDDLLLLUUUURRRRUUUULLLLUUUURRRRUU3DDDDDUUUUUUUUUUURRR" +
  "RRRRRUUUULLLLDDDDDDDDRRRRUUUURRRRRRRRDDDDLLLLUUUUUUUURRRRDDDDDDDDDDDDDDD" +
  "DDDDDRRURRDDDDDDDDRRRRUUUULLLLLLLLUUUULLLLUUUURRRRRRRRUUUURRRRDDDDDDDDLL" +
  "LLUUUUUUUUUUUULLLRRRRRRRUUUUUUUULLLLLLLRRRDDDDDDDUUDDDLLLLLLLLDDDDDDUUDD" +
  "DDLLLLUUUUUUUURRRRRRRRRRRRUUUURRRLLLDDDDDDDDDDDDDDDDRRRRDDDD3LLLLDDDDLLL" +
  "LUUUULLLLDDDUUUDDDDLLLRRRRRRLLLLLLLLLLLLLLLLLRRLRLLLLLLLLUUUULLLLLLLLDDD" +
  "UUULLLRRRRRLRRRLLLLLLLLDDDDDDDUUUDDDDDDDUUURRRRDDDDDDDDDDDDDDDDLLLLDDDDR";
const escape = "RRRRRRRUUUURRRRUUUURRRRUUUURRRRRRRRUUUURRRRR";
const directions: Record<string, Direction> = { U: "up", L: "left", D: "down", R: "right" };

/** The failure recording releases all keys when the exit opens. */
export function createReplay(
  engine: GameEngine,
  ending: ReplayEnding,
  visible: Parameters<GameEngine["useItem"]>[1] = () => true,
): (step: number) => void {
  const inputs = ending === "cleared" ? collection + escape : collection;
  let index = 0;
  let nextStep = 0;
  let held: Direction | null = null;
  return (step) => {
    if (step !== nextStep) return;
    if (held) {
      engine.releaseDirection(held);
      held = null;
      nextStep += 3;
      return;
    }
    while (index < inputs.length) {
      const command = inputs[index++];
      if (directions[command]) {
        held = directions[command];
        engine.pressDirection(held);
        nextStep += 24;
        return;
      }
      if (command === "E") {
        engine.useHammer();
        nextStep += 21;
        return;
      }
      engine.useItem(Number(command) - 1, visible);
    }
  };
}
