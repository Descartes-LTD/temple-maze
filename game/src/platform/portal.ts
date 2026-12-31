/**
 * Build-time portal configuration (see `game/vite.config.ts`).
 *
 * Baseline builds have no `portal.config.json` and compile to the `none`
 * platform with the original root base and offline service worker. A release
 * branch adds `game/portal.config.json`; because `__PORTAL__` is injected with
 * Vite's `define`, no baseline source file needs to change per portal.
 */
export interface PortalConfig {
  /** Adapter id under `src/platform/adapters/<platform>/index.ts`, or "none". */
  platform: string;
  /** GameMonetize gameId / Y8 gameId. Public identifiers, baked into the bundle. */
  gameId?: string;
  /** Y8 application id. */
  appId?: string;
  /** Vite `base`. Portals host under a sub-path, so they use "./". */
  base: string;
  /** Keep the offline service worker and PWA manifest links (web builds only). */
  offline: boolean;
  /** SDK hosts expected in the bundle; used by `scripts/pack-portal.mjs`. */
  sdkHosts?: string[];
}

export const portal: PortalConfig = __PORTAL__;
