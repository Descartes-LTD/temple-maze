// Release-candidate browser gate. Starts its own Vite production preview on
// port 4176, uses an isolated Chromium profile (mobile + touch + DPR 3), and
// verifies the service-worker offline shell, settings persistence, responsive
// control layout, WebGL context recovery, every relic pickup/restore path and
// the DPR/pixel caps. Set ART_SHOTS=1 to refresh the screenshots in game/docs.
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { preview, runnerImport } from "vite";
import { routes, replayCommands } from "./whitebox/checkpoint.mjs";
const {
  module: { freshSave, SAVE_KEY },
} = await runnerImport("./src/core/save.ts");
const {
  module: { getLevelRecord },
} = await runnerImport("./src/core/progress.ts");
const {
  module: { temples },
} = await runnerImport("./src/data/levels/campaign.ts");
const base = freshSave();
base.language = "zh-CN";
for (const id of temples)
  base.progress.records["normal:" + id] = { ...getLevelRecord(base.progress, "normal", id), bestStars: 1 };
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH ?? "C:/Program Files/Google/Chrome/Application/chrome.exe",
  headless: true,
  args: ["--enable-unsafe-swiftshader"],
});
const server = await preview({ preview: { port: 4176, host: "127.0.0.1", open: false }, logLevel: "error" });
const url = new URL(server.resolvedUrls.local[0]);
url.searchParams.set("ui", "dom");
const context = await browser.newContext({
  viewport: { width: 844, height: 390 },
  deviceScaleFactor: 3,
  hasTouch: true,
  isMobile: true,
});
const page = await context.newPage();
page.setDefaultTimeout(8000);
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => {
  if (m.type() === "error") errors.push(m.text());
});
const photo = async (name) => {
  if (process.env.ART_SHOTS) await page.screenshot({ path: "docs/p7-" + name + ".png", scale: "css" });
};
const read = () => page.evaluate((key) => JSON.parse(localStorage.getItem(key)), SAVE_KEY);
const load = async (save) => {
  await page.evaluate(([k, s]) => localStorage.setItem(k, JSON.stringify(s)), [SAVE_KEY, save]);
  await page.reload({ waitUntil: "domcontentloaded" });
};
async function layout(width, height, challenge = false) {
  await page.setViewportSize({ width, height });
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const result = await page.evaluate(() => {
    const rect = (selector) => document.querySelector(selector).getBoundingClientRect();
    const stage = rect("#temple");
    const failures = [];
    const elements = [".stats", "header", "#atlas", "#pause", "#pad", ".gear", "footer"].filter(
      (s) => rect(s).width,
    );
    elements.forEach((name, i) => {
      const a = rect(name);
      if (
        a.x < stage.left - 1 ||
        a.y < stage.top - 1 ||
        a.right > stage.right + 1 ||
        a.bottom > stage.bottom + 1
      )
        failures.push(name + " out");
      for (const n of elements.slice(i + 1)) {
        const b = rect(n);
        if (
          Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 &&
          Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1
        )
          failures.push(name + " hits " + n);
      }
    });
    const slot = rect("#relic-slot");
    const canvas = document.querySelector("#world");
    return {
      failures,
      width: slot.width,
      aspect: stage.width / stage.height,
      pixels: canvas.width * canvas.height,
      dpr: canvas.width / canvas.clientWidth,
    };
  });
  assert.deepEqual(result.failures, [], width + "x" + height + JSON.stringify(result));
  assert(result.width >= 32 && result.dpr < 1.61 && result.pixels <= 2410000, JSON.stringify(result));
  if (challenge) assert(Math.abs(result.aspect - 16 / 9) < 0.005);
}
try {
  await page.goto(url.href);
  await page.waitForSelector("#depart");
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  await context.setOffline(true);
  await page.reload();
  await page.waitForSelector("#depart");
  assert((await page.evaluate(async () => await (await fetch("/notices.txt")).text())).includes("three"));
  console.log("Offline shell and credits passed");
  await context.setOffline(false);
  await load(base);
  await page.click('[data-page="settings"]');
  await page.check('[data-option="symbols"]');
  await page.check('[data-option="motion"]');
  await page.locator('[data-option="musicVolume"]').fill("35");
  await page.locator('[data-option="sfxVolume"]').fill("65");
  await page.reload();
  await page.click('[data-page="settings"]');
  assert.equal(await page.inputValue('[data-option="musicVolume"]'), "35");
  assert.equal(await page.inputValue('[data-option="sfxVolume"]'), "65");
  assert(await page.isChecked('[data-option="motion"]'));
  assert(await page.isChecked('[data-option="symbols"]'));
  await page.click('[data-page="route"]');
  await page.click("#depart");
  await page.waitForSelector("#countdown");
  assert.equal(await page.innerHTML("#relic-slot"), "");
  for (const [w, h] of [
    [320, 568],
    [360, 800],
    [390, 844],
    [568, 320],
    [667, 375],
    [740, 360],
    [844, 390],
    [915, 412],
    [932, 430],
    [1024, 768],
    [1180, 820],
    [1280, 720],
    [1920, 1080],
  ])
    await layout(w, h);
  const insets = async (enabled) =>
    page.evaluate((enabled) => {
      const style = document.querySelector("#temple").style;
      for (const [side, size] of Object.entries({ left: 44, right: 44, bottom: 21, top: 14 })) {
        style.setProperty("--" + side, enabled ? size + "px" : null);
      }
    }, enabled);
  await insets(true);
  await layout(844, 390);
  await insets(false);
  await page.waitForSelector("#countdown", { state: "hidden" });
  await photo("empty");
  await page.evaluate(() => {
    const gl = document.querySelector("#world").getContext("webgl2");
    window.loss = gl.getExtension("WEBGL_lose_context");
    loss.loseContext();
  });
  await page.waitForSelector("#graphics-lost");
  const frozen = (await read()).active;
  await page.waitForTimeout(250);
  await page.evaluate(() => loss.restoreContext());
  await page.waitForSelector("#graphics-lost", { state: "hidden" });
  await page.waitForSelector("#resume");
  assert.deepEqual((await read()).active, frozen);
  await page.click("#resume");
  await page.waitForTimeout(300);
  await page.click("#pause");
  assert((await read()).active.step > frozen.step);
  page.once("dialog", (d) => d.accept());
  await page.click("#return");
  console.log("DPR, controls, preferences, context loss and resume passed");
  await page.click('[data-mode="challenge"]');
  await page.click("#depart");
  for (const [w, h] of [
    [390, 844],
    [844, 390],
    [1024, 768],
    [1680, 720],
  ])
    await layout(w, h, true);
  await page.click("#pause");
  page.once("dialog", (d) => d.accept());
  await page.click("#return");
  await layout(844, 390);
  await page.click('[data-page="settings"]');
  await page.uncheck('[data-option="motion"]');
  await page.uncheck('[data-option="symbols"]');
  // Replay an actual route only up to the wall. The last move is live input.
  for (const route of routes.runs.filter((r) => r.difficulty === "normal")) {
    const { seed, id } = route;
    let input;
    const all = replayCommands(route, (r) => (input = r));
    const { step, key } = input;
    const commands = all.filter(([at]) => at < step);
    await load({ ...base, temple: id, active: { seed, step, commands, rules: routes.rules, items: [] } });
    await page.waitForSelector("#resume");
    assert.equal(await page.innerHTML("#relic-slot"), "");
    await page.click("#resume");
    await page.keyboard.press({ U: "w", D: "s", L: "a", R: "d" }[key], { delay: 280 });
    const item = `#relic-slot [data-relic="${id}"]`;
    await page.waitForSelector(item);
    assert.doesNotMatch(await page.innerText("#effects"), /已获得圣遗物|已持有钥匙/);
    await page.waitForTimeout(400);
    if (id === "egypt") await photo("pickup");
    await page.click("#pause");
    await page.reload();
    await page.waitForSelector("#resume");
    assert(await page.isVisible(item));
    console.log(id, await page.getAttribute("#relic-slot", "title"), "pickup/restore passed");
    page.once("dialog", (d) => d.accept());
    await page.click("#return");
    assert(!(await read()).progress.records["normal:" + id].relicObtained);
  }
  for (const id of temples)
    Object.assign(base.progress.records["normal:" + id], {
      relicObtained: true,
      border: "gold",
      bestStars: 3,
    });
  await load({ ...base, temple: "egypt" });
  await page.click('[data-page="codex"]');
  assert.equal(await page.locator(".codex .carving").count(), 5);
  await page.setViewportSize({ width: 1080, height: 526 });
  await page.evaluate(() => document.fonts.ready);
  await photo("relics");
  await page.click('[data-page="route"]');
  await page.setViewportSize({ width: 844, height: 390 });
  await page.click("#depart");
  assert(await page.isVisible('#relic-slot [data-relic="egypt"]'));
  await page.waitForSelector("#countdown", { state: "hidden" });
  await photo("mobile");
  await page.click("#pause");
  page.once("dialog", (d) => d.accept());
  await page.click("#return");
  await page.click('[data-mode="hard"]');
  await page.click("#depart");
  assert.equal(await page.innerHTML("#relic-slot"), "");
  assert.deepEqual(errors, []);
  console.log("All release checks passed.");
} finally {
  if (errors.length) console.error(errors);
  await browser.close();
  await server.close();
}
