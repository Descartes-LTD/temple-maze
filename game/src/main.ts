/**
 * Browser entry point.
 *
 * Default route boots the Three.js app. Production builds additionally register
 * the generated service worker; the 2D rule debugger stays available through
 * `?mode=2d` and never shares a run with the campaign flow.
 */
import { initI18n, t } from "./i18n";

const root = document.getElementById("app");
if (!root) throw new Error("Missing #app root element");

if (import.meta.env.PROD && "serviceWorker" in navigator) {
  // Offline caching is optional, including in browsers with restricted storage.
  void navigator.serviceWorker.register("/sw.js").catch(() => {});
}
await initI18n("en");
if (new URLSearchParams(location.search).get("mode") === "2d") {
  await import("./style.css");
  const { DebugApp } = await import("./debug2d/DebugApp");
  new DebugApp(root);
} else {
  try {
    const { TempleApp } = await import("./render/TempleApp");
    await new TempleApp().start(root);
  } catch (error) {
    console.error(error);
    const link = document.createElement("a");
    link.href = "?mode=2d";
    link.textContent = t("scene.fallback");
    root.replaceChildren(link);
  }
}
