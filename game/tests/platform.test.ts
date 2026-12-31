import { describe, expect, it } from "vitest";
import { platform } from "../src/platform";
import none from "../src/platform/adapters/none";
import { portal } from "../src/platform/portal";

describe("platform layer", () => {
  it("keeps the no-op adapter inert", async () => {
    const paused: boolean[] = [];
    await none.init({ setAdPaused: (value) => paused.push(value) });
    none.ready();
    await none.runStart({ firstRunInSession: true });
    none.runEnd({ firstRunInSession: true, reason: "result" });
    expect(paused).toEqual([]);
  });

  it("matches the build mode in portal.config.json", () => {
    if (portal.platform === "none") {
      expect(platform.id).toBe("none");
      expect(portal.base).toBe("/");
      expect(portal.offline).toBe(true);
    } else {
      expect(platform.id).toBe(portal.platform);
      expect(portal.base).toBe("./");
      expect(portal.offline).toBe(false);
    }
  });
});
