// Pixi in-game HUD smoke (default UI). Drives the real Pixi canvas with pointer
// input: pause, resume and the on-screen D-pad must reach the game logic.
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
const url = base;
try {
  await page.goto(url, { waitUntil: "networkidle" });
  await page.waitForFunction(() => window.__pixiHub && window.__pixiHub.keys().length > 0);
  assert.equal(
    await page.evaluate(() => document.querySelectorAll("#atlas,#pad,#slots,#menu,#lesson,#bench,#graphics-lost").length),
    0,
    "legacy DOM interface nodes are still in the page",
  );
  await page.evaluate(() => window.__pixiHub.press("depart"));
  await page.waitForFunction(() => window.__pixiHub.open() === false);
  await page.waitForFunction(() => window.__pixiHud?.state()?.countdown?.visible === true);
  await page.waitForFunction(() => window.__pixiHud?.state()?.countdown?.visible === false);
  assert.equal(await page.locator("#pixi-hud").count(), 1);

  const before = await page.evaluate(() => window.__temple?.tile());
  await page.mouse.move(98, 622);
  await page.mouse.down();
  await page.waitForTimeout(500);
  await page.mouse.up();
  await page.waitForTimeout(120);
  const after = await page.evaluate(() => window.__temple?.tile());
  assert.notEqual(after, before, "on-screen D-pad did not move the player");

  // Real click on the Pixi pause button, then on its Resume button.
  await page.mouse.click(1232, 48);
  await page.waitForFunction(() => window.__pixiHud?.state()?.menu != null);
  await page.waitForTimeout(400);
  await page.mouse.click(640, 355);
  await page.waitForFunction(() => window.__pixiHud?.state()?.menu == null);

  // Keyboard map toggle is handled entirely by Pixi state.
  const mapBefore = await page.evaluate(() => window.__pixiHud.state().mapExpanded);
  await page.keyboard.press("m");
  await page.waitForFunction((before) => window.__pixiHud.state().mapExpanded === !before, mapBefore);
  await page.keyboard.press("Escape");
  await page.waitForFunction((before) => window.__pixiHud.state().mapExpanded === before, mapBefore);

  assert.deepEqual(errors, [], "console/page errors: " + JSON.stringify(errors));
  console.log("Pixi HUD smoke passed: pause/resume and touch pad reached the game");
} finally {
  await browser.close();
}
