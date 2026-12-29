import { generateLevel } from "../../core/levelGenerator";
import type { Difficulty, LevelDefinition } from "../../core/types";
import { layoutSpec, parameters, type Temple } from "./balance";
import qin from "./frozen/qin.json";
import inca from "./frozen/inca.json";
import egypt from "./frozen/egypt.json";
import angkor from "./frozen/angkor.json";
import atlantis from "./frozen/atlantis.json";
export * from "./balance";

// JSON widens numeric literals. The freeze check and validateLevel tests cover the schema.
const frozen = { qin, inca, egypt, angkor, atlantis } as Record<
  Temple,
  { seed: number; extraLoopRatio: number; layout: Omit<LevelDefinition, "baseParams"> }
>;

export function campaignLevel(id: Temple, difficulty: Difficulty, seed: number): LevelDefinition {
  const level =
    difficulty === "challenge"
      ? generateLevel(layoutSpec(id, difficulty, seed))
      : structuredClone(frozen[id].layout);
  return { ...level, baseParams: parameters(id, difficulty) };
}
