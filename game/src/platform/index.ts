/**
 * Platform layer entry.
 *
 * The adapter is chosen at build time from `portal.config.json`. Adapters are
 * discovered with `import.meta.glob`, so a release branch only adds a folder
 * and a config file; baseline files are never edited per portal.
 */
import type { PlatformAdapter, PlatformHost } from "./types";
import { portal } from "./portal";
import none from "./adapters/none";

const adapters = import.meta.glob<{ default: PlatformAdapter }>("./adapters/*/index.ts", {
  eager: true,
});

function select(): PlatformAdapter {
  const id = portal.platform;
  if (!/^[a-z0-9][a-z0-9-]*$/.test(id)) return none;
  return adapters[`./adapters/${id}/index.ts`]?.default ?? none;
}

const active = select();

/**
 * Every call is isolated: an adapter exception is logged and swallowed so a
 * portal SDK can never break the game loop or block boot.
 */
export const platform: PlatformAdapter = {
  id: active.id,
  async init(host: PlatformHost) {
    try {
      await active.init(host);
    } catch (error) {
      console.warn("[platform] init failed", error);
    }
  },
  ready() {
    try {
      active.ready();
    } catch (error) {
      console.warn("[platform] ready failed", error);
    }
  },
  async runStart(ctx) {
    try {
      await active.runStart(ctx);
    } catch (error) {
      console.warn("[platform] runStart failed", error);
    }
  },
  runEnd(ctx) {
    try {
      active.runEnd(ctx);
    } catch (error) {
      console.warn("[platform] runEnd failed", error);
    }
  },
};
