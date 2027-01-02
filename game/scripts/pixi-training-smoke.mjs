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
  await page.waitForFunction(() => window.__pixiHud?.state()?.trainingModal?.kind === "lesson");
  await page.waitForTimeout(700);
  // Real click on the Pixi "Start practice" primary button.
  await page.mouse.click(640, 385);
  await page.waitForFunction(
    () => window.__pixiHud?.state()?.lesson != null && window.__pixiHud?.state()?.trainingModal == null,
  );
  await page.waitForTimeout(500);
  const state = await page.evaluate(() => ({
    hasLesson: window.__pixiHud.state().lesson != null,
    hasTrainingModal: window.__pixiHud.state().trainingModal != null,
    hasPixiHud: !!document.getElementById("pixi-hud"),
    legacyNodes: document.querySelectorAll("#atlas,#pad,#slots,#menu,#lesson,#bench,#graphics-lost").length,
  }));
  assert.equal(state.hasLesson, true, "Pixi lesson HUD state missing");
  assert.equal(state.hasTrainingModal, false, "trial intro menu should close after Start practice");
  assert.equal(state.hasPixiHud, true, "Pixi HUD canvas missing");
  assert.equal(state.legacyNodes, 0, "legacy DOM interface nodes are still in the page");

  // Escape pauses the lesson and shows the Pixi lesson menu.
  await page.keyboard.press("Escape");
  await page.waitForFunction(
    () => window.__pixiHud.state().lesson == null && window.__pixiHud.state().trainingModal?.kind === "lesson",
  );
  await page.evaluate(() => window.__pixiHud.action("court"));
  await page.waitForFunction(() => window.__pixiHub.open() === true);

  // Craft trial: after Start practice the Pixi practice bench takes over.
  await page.evaluate(() => window.__pixiHub.press("trial:craft"));
  await page.waitForFunction(() => window.__pixiHud?.state()?.trainingModal?.kind === "lesson");
  await page.waitForTimeout(400);
  await page.mouse.click(640, 385);
  await page.waitForFunction(
    () => window.__pixiHud?.state()?.trainingModal?.kind === "bench" && window.__pixiHud?.state()?.lesson == null,
  );
  const bench = await page.evaluate(() => window.__pixiHud.state().trainingModal);
  assert(bench.items?.length >= 2, "practice bench items missing: " + JSON.stringify(bench));
  assert(bench.buttons.some((b) => b.action === "practice"), "practice bench action missing");

  assert.deepEqual(errors, [], "console/page errors: " + JSON.stringify(errors));
  console.log("Pixi training smoke passed: trial menu, Start practice click, lesson HUD and practice bench");
} finally {
  await browser.close();
}
