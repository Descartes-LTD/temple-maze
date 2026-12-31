/**
 * Browser entry point.
 *
 * Default route boots the Three.js app. Production builds additionally register
 * the generated service worker when the build is offline-enabled (baseline /
 * web builds; portal builds have `portal.offline === false`); the 2D rule
 * debugger stays available through `?mode=2d` in baseline/web builds only and
 * never shares a run with the campaign flow, nor does it initialise the
 * platform layer. Portal builds ignore the developer routes.
 */
import { initI18n, t } from "./i18n";
import { portal } from "./platform/portal";

const root = document.getElementById("app");
if (!root) throw new Error("Missing #app root element");

if (import.meta.env.PROD && portal.offline && "serviceWorker" in navigator) {
  // Offline caching is optional, including in browsers with restricted storage.
  void navigator.serviceWorker.register("/sw.js").catch(() => {});
}
await initI18n("en");
// Development routes exist only in the baseline/web build. Portal review
// guidelines require development content to be absent, so portal builds
// ignore `?mode=2d` and `?mode=lab` and boot the regular game.
const devRoutes = portal.platform === "none";
if (devRoutes && new URLSearchParams(location.search).get("mode") === "2d") {
  await import("./style.css");
  const { DebugApp } = await import("./debug2d/DebugApp");
  new DebugApp(root);
} else {
  try {
    const { TempleApp } = await import("./render/TempleApp");
    const { platform } = await import("./platform");
    const app = new TempleApp();
    // Adapters always resolve (timeouts inside); the game boots either way.
    await platform.init(app.platformHost);
    await app.start(root);
  } catch (error) {
    console.error(error);
    if (devRoutes) {
      const link = document.createElement("a");
      link.href = "?mode=2d";
      link.textContent = t("scene.fallback");
      root.replaceChildren(link);
    } else {
      root.textContent = t("scene.fallback");
    }
  }
}
