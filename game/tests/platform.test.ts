import { describe, expect, it } from "vitest";
import { platform } from "../src/platform";
import { portal } from "../src/platform/portal";

describe("platform layer", () => {
  it("uses the no-op adapter for baseline builds without a portal config", async () => {
    expect(portal.platform).toBe("none");
    expect(platform.id).toBe("none");
    const paused: boolean[] = [];
    await platform.init({ setAdPaused: (value) => paused.push(value) });
    platform.ready();
    await platform.runStart({ firstRunInSession: true });
    platform.runEnd({ firstRunInSession: true, reason: "result" });
    expect(paused).toEqual([]);
  });

  it("keeps the baseline web build root-based and offline-enabled", () => {
    expect(portal.base).toBe("/");
    expect(portal.offline).toBe(true);
  });
});
