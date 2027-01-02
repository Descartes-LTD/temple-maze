/**
 * Build configuration shared by baseline and portal release branches.
 *
 * Baseline has no `portal.config.json`: root base "/", offline service worker
 * enabled, `none` platform. A release branch adds `game/portal.config.json`
 * (platform, ids, base "./", offline false) and the matching adapter folder.
 * No baseline file changes between portals.
 */
import { existsSync, readFileSync } from "node:fs";
import { defineConfig, type Plugin } from "vite";

interface PortalConfig {
  platform: string;
  gameId?: string;
  appId?: string;
  base: string;
  offline: boolean;
  sdkHosts?: string[];
}

const portalFile = new URL("./portal.config.json", import.meta.url);
const configured: Partial<PortalConfig> = existsSync(portalFile)
  ? (JSON.parse(readFileSync(portalFile, "utf8")) as Partial<PortalConfig>)
  : {};
const isPortal = typeof configured.platform === "string" && configured.platform !== "none";
const portal: PortalConfig = {
  platform: "none",
  base: isPortal ? "./" : "/",
  offline: !isPortal,
  ...configured,
};

/**
 * Portal builds are hosted under a sub-path, so root-absolute public links
 * (favicon, touch icon) are rewritten relative and the PWA manifest link is
 * dropped. Vite already rewrites CSS/JS asset URLs for a relative base.
 */
function portalHtml(): Plugin {
  return {
    name: "temple-maze-portal-html",
    transformIndexHtml: {
      order: "post",
      handler(html) {
        if (portal.offline) return html;
        return html
          .replace(/\s*<link rel="manifest"[^>]*>/g, "")
          .replace(/\s*<link rel="apple-touch-icon"[^>]*>/g, "")
          .replace(/\b(href|src)="\/(?!\/)/g, '$1="./');
      },
    },
  };
}

export default defineConfig({
  base: portal.base,
  define: {
    __PORTAL__: JSON.stringify(portal),
    // Baseline keeps the 2D rule debugger; portal artifacts must not contain it.
    __DEV_ROUTES__: JSON.stringify(!isPortal),
  },
  plugins: [portalHtml()],
});
