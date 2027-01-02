// 3D scene smoke: keyboard/touch input, responsive viewport, minimap pixels,
// localization, pause/replay and per-frame render budgets. Connects to
// SMOKE_URL (default local Vite dev server); Chrome must support WebGL 2.
import {checkMapVisibility} from "./map-visibility.mjs";
import { chromium } from "playwright-core";
import assert from "node:assert/strict";

const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH ?? "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  headless: true,
  args: ["--enable-unsafe-swiftshader"],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, hasTouch: true });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => {
  if (m.type() === "error") errors.push(m.text());
});
const tile = () => page.getAttribute("#temple", "data-tile");
// Read actual rendered markers in the fixed 31x31 arena, independent of HUD counts.
const mapPixel = (x, y) =>
  page.locator("#map").evaluate((map, [x, y]) => {
    const cell = map.width / 31;
    return Array.from(map.getContext("2d").getImageData((x + 0.5) * cell, (y + 0.5) * cell, 1, 1).data);
  }, [x, y]);
// Locate the four solid masks, excluding translucent, stationary altar rings.
const patrolMarkers = () =>
  page.locator("#map").evaluate((map) => {
    const { width, height } = map;
    const pixels = map.getContext("2d").getImageData(0, 0, width, height).data;
    return [0xe53935, 0xf48fb1, 0x3f8cff, 0xffa726].map((color) => {
      let x = 0, y = 0, count = 0;
      for (let i = 0; i < pixels.length; i += 4) {
        if (((pixels[i] << 16) | (pixels[i + 1] << 8) | pixels[i + 2]) !== color) continue;
        x += (i / 4) % width;
        y += Math.floor(i / 4 / width);
        count++;
      }
      if (count < 40) throw new Error("Missing patrol marker " + color.toString(16));
      return { x: x / count, y: y / count };
    });
  });
const performanceSamples = [];
async function sample(realTime = false) {
  const metrics = await page.innerText("#metrics");
  const [fps, calls, triangles] = metrics.match(/\d+/g).map(Number);
  assert(calls > 0 && calls <= 120, metrics);
  assert(triangles > 0 && triangles <= 150000, metrics);
  performanceSamples.push({
    fps: realTime ? fps : undefined,
    calls,
    triangles,
    viewport: page.viewportSize(),
  });
}
try {
  // Only measure FPS with the real clock. Virtual time exercises long runs.
const url = new URL(process.env.SMOKE_URL ?? "http://127.0.0.1:5173/");
url.searchParams.set("mode", "lab");
url.searchParams.set("ui", "dom");
  await page.goto(url.href, { waitUntil: "networkidle" });
  await page.waitForSelector("#temple[data-tile]", { timeout: 6000 });
  await page.waitForSelector("#countdown[hidden]", { state:"attached" });
  await page.waitForTimeout(2100);
  await page.click("#pause");
  await sample(true);
  await page.clock.install();
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForSelector("#temple[data-tile]", { timeout: 6000 });
  assert(await page.isVisible("#countdown"));
  await page.clock.fastForward(3000);
  assert(await page.isHidden("#countdown"));
  const start = await tile();
  const patrolStart = await patrolMarkers();
  const coin = await mapPixel(13, 23);
  const gem = await mapPixel(5, 20);
  assert(coin[0] > 220 && coin[1] > 180 && coin[2] < 120, "gold coin missing at start");
  assert(gem[0] < 130 && gem[1] > 200 && gem[2] > 180, "jade gem missing at start");
  const focus = await page.evaluate(() => document.activeElement.tagName);
  await page.keyboard.down("Tab");
  await page.keyboard.down("Tab"); // auto-repeat must not close the map or move focus
  await page.keyboard.up("Tab");
  assert.equal(await page.evaluate(() => document.activeElement.tagName), focus);
  assert(await page.isVisible("#atlas .legend"));
  await checkMapVisibility(page);
  await page.keyboard.press("Tab");
  assert(await page.isHidden("#atlas .legend"));
  await page.keyboard.press("m");
  assert(await page.isVisible("#atlas .legend"));
  assert.equal(await page.innerText(".map-guards"), "Guardians");
  await page.clock.fastForward(1400);
  const patrolNow = await patrolMarkers();
  patrolNow.forEach(({ x, y }, i) => {
    assert(Math.hypot(x - patrolStart[i].x, y - patrolStart[i].y) > 14, "Patrol marker did not move");
  });
  assert.equal(await page.innerText("#gems-left"), "8");
  await page.setViewportSize({ width: 390, height: 844 });
  await checkMapVisibility(page);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.keyboard.press("Escape");
  assert(await page.isHidden("#atlas .legend"));
  assert(await page.isHidden("#menu"));
  await page.keyboard.down("ArrowUp");
  await page.clock.fastForward(1900);
  await page.keyboard.up("ArrowUp");
  assert.notEqual(await tile(), start);
  await page.waitForSelector("#slots button:not(:disabled)", { timeout: 2000 });
  const empty = await mapPixel(13, 23);
  assert.notDeepEqual(empty, coin);
  assert.deepEqual(await mapPixel(5, 20), gem);
  await page.keyboard.down("ArrowLeft");
  await page.clock.fastForward(3600);
  await page.keyboard.up("ArrowLeft");
  await page.keyboard.down("ArrowUp");
  await page.clock.fastForward(1350);
  await page.keyboard.up("ArrowUp");
  await page.click("#atlas");
  assert.deepEqual(await mapPixel(5, 20), empty);
  assert.equal(await page.innerText("#gems-left"), "7");
  const [collected, total] = (await page.innerText("#coins")).split("/").map(Number);
  assert(collected > 0 && total - collected > 10);
  assert.equal(await page.innerText("#coins-left"), String(total - collected));
  await page.click("#atlas");
  await page.keyboard.press("Escape");
  await sample();
  await page.locator("#resume").focus();
  await page.keyboard.press("Tab");
  assert(await page.locator("#retry").evaluate((b) => document.activeElement === b));
  assert(await page.isHidden("#atlas .legend"));
  const pausedTime = await page.innerText("#clock");
  await page.clock.fastForward(4000);
  assert.equal(await page.innerText("#clock"), pausedTime);
  await page.click("#language");
  await page.selectOption("#level", "challenge");
  await page.click("#new");
  await page.clock.fastForward(3050);
  const seed = await page.innerText("#seed");
  assert.equal(await page.innerText("#mode"), "挑战");
  for (const [width, height] of [
    [1024, 768],
    [844, 390],
    [1680, 720],
  ]) {
    await page.setViewportSize({ width, height });
    const rect = await page.locator("#world").boundingBox();
    assert(Math.abs(rect.width / rect.height - 16 / 9) < 0.005, JSON.stringify(rect));
  }
  await page.setViewportSize({ width: 844, height: 390 });
  await page.tap("#atlas");
  assert.match(await page.innerText("#atlas .legend"), /剩余/);
  await checkMapVisibility(page);
  const legend = await page.locator("#atlas .legend").boundingBox();
  assert(legend.y + legend.height <= 390);
  await page.tap("#atlas");
  assert(await page.isHidden("#atlas .legend"));
  const cdp = await page.context().newCDPSession(page);
  const spawn = await tile();
  // A random challenge spawn may have a wall immediately to the north.
  for (const direction of ["up", "left", "down", "right"]) {
    const button = page.locator(`[data-dir="${direction}"]`);
    const rect = await button.boundingBox();
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [{ x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 }],
    });
    await page.clock.fastForward(500);
    assert(await button.evaluate((b) => b.classList.contains("pressed")), direction);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    if ((await tile()) !== spawn) break;
  }
  assert.notEqual(await tile(), spawn, seed);
  await page.tap("#pause");
  await sample();
  await page.click("#retry");
  assert.equal(await page.innerText("#seed"), seed);
  assert.equal(await tile(), spawn);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.click("#pause");
  for (const [button, expected] of [
    ["clear", "已通关"],
    ["fail", "失败"],
  ]) {
    await page.click("#watch-" + button);
    await page.clock.fastForward(15000);
    await page.keyboard.press("Escape");
    await page.clock.fastForward(4000);
    await page.click("#resume");
    await page.clock.fastForward(26000);
    await page.waitForSelector("#menu:not([hidden])", { timeout: 3000 });
    assert.equal(await page.innerText("#heading"), expected);
    assert.match(await page.innerText("#summary"), /5490/);
    await sample();
  }
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ performanceSamples, errors }, null, 2));
} finally {
  await browser.close();
}
