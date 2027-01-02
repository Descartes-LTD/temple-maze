/**
 * Browser entry point.
 *
 * Boots the Three.js/Pixi app. Production builds additionally register the
 * generated service worker when the build is offline-enabled (baseline / web
 * builds; portal builds have `portal.offline === false`).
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
try {
  const { TempleApp } = await import("./render/TempleApp");
  const { platform } = await import("./platform");
  const app = new TempleApp();
  // Adapters always resolve (timeouts inside); the game boots either way.
  await platform.init(app.platformHost);
  await app.start(root);
} catch (error) {
  console.error(error);
  root.textContent = t("scene.fallback");
}
