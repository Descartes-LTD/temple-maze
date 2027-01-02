// Pixi-rendered hub smoke (opt-in via ?ui=pixi while the DOM hub is still
// present for regression coverage). Verifies real pointer input, every hub
// page and the departure hand-off back to the game.
import assert from "node:assert/strict";
import { chromium } from "playwright-core";

const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH ?? "C:/Program Files/Google/Chrome/Application/chrome.exe",
  headless: true,
  args: ["--enable-unsafe-swiftshader"],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.setDefaultTimeout(15000);
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => {
  if (m.type() === "error") errors.push(m.text());
});
const base = process.env.SMOKE_URL ?? "http://127.0.0.1:5173/";
const url = base + (base.includes("?") ? "&" : "?") + "ui=pixi";
try {
  await page.goto(url, { waitUntil: "networkidle" });
  await page.waitForFunction(() => window.__pixiHub && window.__pixiHub.keys().length > 0);
  assert.equal(await page.evaluate(() => window.__pixiHub.page()), "route");
  assert((await page.evaluate(() => window.__pixiHub.keys())).includes("depart"));

  // Real pointer event through the Pixi canvas (not just the test bridge).
  await page.mouse.click(365, 90);
  await page.waitForFunction(() => window.__pixiHub.page() === "training");
  let keys = await page.evaluate(() => window.__pixiHub.keys());
  assert(keys.includes("trial:walk"), "training page lacks trial actions");

  for (const p of ["workshop", "codex", "history", "settings", "route"]) {
    await page.evaluate((page) => window.__pixiHub.press("page:" + page), p);
    await page.waitForFunction((page) => window.__pixiHub.page() === page, p);
    await page.waitForTimeout(250);
    keys = await page.evaluate(() => window.__pixiHub.keys());
    if (p === "codex") assert(keys.includes("guide:qin"), "codex guide tabs missing");
    if (p === "settings") {
      assert(keys.includes("sound"), "settings sound toggle missing");
      assert(keys.includes("notices"), "settings credits link missing");
      assert(keys.includes("reset-training"), "settings reset missing");
    }
  }

  await page.evaluate(() => window.__pixiHub.press("depart"));
  await page.waitForFunction(() => window.__pixiHub.open() === false);
  await page.waitForSelector("#countdown", { state: "visible" });
  assert.deepEqual(errors, [], "console/page errors: " + JSON.stringify(errors));
  console.log("Pixi hub smoke passed: pages, pointer tab click and departure hand-off");
} finally {
  await browser.close();
}
