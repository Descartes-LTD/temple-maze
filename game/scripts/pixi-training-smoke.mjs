// Pixi-rendered Trial Court menu and lesson HUD smoke (default UI).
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
try {
  await page.goto(base, { waitUntil: "networkidle" });
  await page.waitForFunction(() => window.__pixiHub && window.__pixiHub.keys().length > 0);
  await page.evaluate(() => window.__pixiHub.press("page:training"));
  await page.waitForFunction(() => window.__pixiHub.page() === "training");
  await page.waitForTimeout(400);
  await page.evaluate(() => window.__pixiHub.press("trial:walk"));
  await page.waitForFunction(() => document.getElementById("lesson-menu")?.hidden === false);
  await page.waitForTimeout(700);
  // Real click on the Pixi "Start practice" primary button.
  await page.mouse.click(640, 385);
  await page.waitForFunction(() => document.getElementById("lesson")?.hidden === false);
  await page.waitForTimeout(500);
  const state = await page.evaluate(() => ({
    lessonDomDisplay: getComputedStyle(document.getElementById("lesson")).display,
    menuHidden: document.getElementById("lesson-menu")?.hidden,
    hasPixiHud: !!document.getElementById("pixi-hud"),
  }));
  assert.equal(state.lessonDomDisplay, "none", "DOM lesson HUD should be replaced by Pixi");
  assert.equal(state.menuHidden, true, "trial intro menu should close after Start practice");
  assert.equal(state.hasPixiHud, true, "Pixi HUD canvas missing");
  assert.deepEqual(errors, [], "console/page errors: " + JSON.stringify(errors));
  console.log("Pixi training smoke passed: trial menu, Start practice click and lesson HUD");
} finally {
  await browser.close();
}
