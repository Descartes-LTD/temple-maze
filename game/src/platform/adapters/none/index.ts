import type { PlatformAdapter } from "../../types";

/** No-op adapter used by baseline builds and as the fallback for missing adapters. */
const none: PlatformAdapter = {
  id: "none",
  async init() {},
  ready() {},
  async runStart() {},
  runEnd() {},
};

export default none;
