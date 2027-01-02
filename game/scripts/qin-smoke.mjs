import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { routes, replayCommands } from "./whitebox/checkpoint.mjs";
const route = routes.runs.find((r) => r.id === "qin" && r.difficulty === "normal");
const commands = replayCommands(route);

const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH ?? "C:/Program Files/Google/Chrome/Application/chrome.exe",
  headless: true,
  args: ["--enable-unsafe-swiftshader"],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.setDefaultTimeout(6500);
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => {
  if (m.type() === "error") errors.push(m.text());
});
const saveKey = "temple-maze.save";
const url = new URL(process.env.SMOKE_URL ?? "http://127.0.0.1:5173/");
url.searchParams.set("ui", "dom");
const photo = async (name) => {
  if (process.env.ART_SHOTS) await page.screenshot({ path: "docs/p5-" + name + ".png" });
};
const metrics = async () => {
  const line = await page.innerText("#metrics");
  const [fps, calls, triangles] = line.match(/\d+/g).map(Number);
  assert(calls > 0 && calls <= 120 && triangles > 0 && triangles <= 150000, line);
  console.log(line);
  return fps;
};
try {
  await page.addInitScript(() => {
    window.probe = { contexts: [], panners: 0, notes: 0 };
    const Base = window.AudioContext;
    window.AudioContext = class extends Base {
      constructor(...args) {
        super(...args);
        window.probe.contexts.push(this);
      }
      createGain() {
        const node = super.createGain();
        if (!this.meter) {
          this.meter = this.createAnalyser();
          node.connect(this.meter);
        }
        return node;
      }
      createPanner() {
        window.probe.panners++;
        return super.createPanner();
      }
      createOscillator() {
        window.probe.notes++;
        return super.createOscillator();
      }
    };
  });
  await page.goto(url.href, { waitUntil: "networkidle" });
  await page.click('[data-page="settings"]');
  await page.click("#hub-sound");
  assert.equal(await page.getAttribute("#hub-sound", "aria-pressed"), "false");
  await page.reload({ waitUntil: "networkidle" });
  await page.evaluate(() => (Math.random = () => 2 / 4294967295));
  await page.click("#depart");
  await page.waitForSelector(".qin #place");
  assert.equal(await page.evaluate(() => probe.contexts.length), 0);
  await page.click("#pause");
  await page.click("#sound");
  await page.click("#resume");
  await page.waitForSelector("#countdown", { state: "hidden" });
  await page.waitForTimeout(2250);
  await page.waitForFunction(() => {
    const meter = probe.contexts.at(-1)?.meter;
    if (!meter) return false;
    const samples = new Float32Array(meter.fftSize);
    meter.getFloatTimeDomainData(samples);
    return samples.some((v) => Math.abs(v) > 0.0001);
  });
  await photo("qin");
  const pixels = await page.evaluate(
    () =>
      new Promise((resolve) =>
        requestAnimationFrame(() => {
          const c = document.createElement("canvas");
          c.width = 100;
          c.height = 60;
          const ctx = c.getContext("2d");
          ctx.drawImage(document.querySelector("#world"), 0, 0, c.width, c.height);
          const p = ctx.getImageData(0, 0, c.width, c.height).data;
          let dark = 0,
            amber = 0,
            slate = 0;
          for (let j = 0; j < p.length; j += 4) {
            const [r, g, b] = p.subarray(j, j + 3);
            if (r + g + b < 18) dark++;
            if (r > 187 && g > 90 && b < 140) amber++;
            if (b > r + 6 && b < 140 && b > 35) slate++;
          }
          resolve({ dark, amber, slate });
        }),
      ),
  );
  console.log("Initial Qin palette", pixels);
  assert(pixels.dark < 1600 && pixels.amber > 20 && pixels.slate > 400);
  assert(
    await page.evaluate(() => {
      for (const label of document.querySelectorAll("header h1,header span")) {
        label.textContent =
          "[" +
          label.textContent +
          " " +
          label.textContent.slice(0, Math.ceil(label.textContent.length * 0.4)) +
          "]";
      }
      const header = document.querySelector("header");
      return header.scrollWidth <= header.clientWidth + 1;
    }),
  );
  await page.keyboard.press("Tab");
  const mapOpacity = await page.locator("#map").evaluate((e) => +getComputedStyle(e).opacity);
  assert(mapOpacity > 0 && mapOpacity < 0.8);
  await page.keyboard.press("m");
  await page.keyboard.down("w");
  await page.waitForTimeout(910);
  await page.keyboard.up("w");
  assert(await page.evaluate(() => probe.notes >= 4));
  await page.evaluate(() => window.dispatchEvent(new Event("blur")));
  await page.waitForSelector("#resume");
  await page.waitForFunction(() => probe.contexts.every((ctx) => ctx.state === "closed"));
  assert((await metrics()) > 0);
  await page.click("#language");
  assert.match(await page.innerText("#sound"), /游戏声音/);
  assert.match(await page.innerText("#place"), /秦陵/);
  await page.click("#resume");
  await page.waitForTimeout(220);
  await page.click("#pause");
  const original = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), saveKey);
  assert.equal(original.active.seed, route.seed);
  async function restore(step) {
    const save = structuredClone(original);
    save.active = {
      seed: route.seed,
      rules: routes.rules,
      items: [],
      step,
      commands: commands.filter(([at]) => at < step),
    };
    await page.evaluate(([key, data]) => localStorage.setItem(key, JSON.stringify(data)), [saveKey, save]);
    await page.reload({ waitUntil: "networkidle" });
    await page.waitForSelector("#resume");
    assert.equal(await page.evaluate(() => probe.contexts.length), 0);
    await metrics();
    await page.click("#resume");
  }
  await restore(route.frenzyAt + 783);
  await page.waitForSelector(".qin.frenzy");
  await page.waitForFunction(() => probe.panners > 0);
  await photo("pursuit");
  await page.click("#pause");
  const stepsBeforeResume = await page.evaluate(() => probe.panners);
  await page.click("#resume");
  await page.waitForFunction((previous) => probe.panners > previous, stepsBeforeResume, { timeout: 1200 });
  await page.click("#pause");
  await page.setViewportSize({ width: 844, height: 390 });
  await restore(route.steps - 62);
  await page.waitForTimeout(180);
  await photo("gate");
  await page.click("#pause");
  await metrics();
  await page.setViewportSize({ width: 390, height: 844 });
  await restore(route.steps - 5);
  await page.waitForSelector("#menu:not([hidden])");
  assert.equal(await page.innerText("#heading"), "已通关");
  const record = await page.evaluate(
    (key) => JSON.parse(localStorage.getItem(key)).progress.records["normal:qin"],
    saveKey,
  );
  assert.equal(record.bestStars, 3);
  assert.equal(record.border, "gold");
  await page.click("#language");
  await page.evaluate(async () => {
    await document.fonts.ready;
    for (const node of document.querySelectorAll(".pane button,.pane h2,.pane p")) {
      node.textContent =
        "[" +
        node.textContent +
        " " +
        node.textContent.slice(0, Math.ceil(node.textContent.length * 0.4)) +
        "]";
    }
  });
  assert(
    await page.evaluate(
      () =>
        document.fonts.check("700 16px TempleSerif") &&
        [...document.querySelectorAll(".pane,.pane button")].every(
          (el) => el.hidden || el.scrollWidth <= el.clientWidth + 1,
        ),
    ),
  );
  // Throttle animation frames in a new run and verify that only the
  // drawing buffer shrinks. Camera aspect, CSS bounds and map stay fixed.
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.clock.install();
  await page.reload({ waitUntil: "networkidle" });
  await page.click("#depart");
  await page.waitForSelector(".qin");
  const before = await page.locator("#world").evaluate((c) => [c.width, c.clientWidth]);
  for (let i = 0; i < 4; i++) await page.clock.fastForward(1100);
  const after = await page.locator("#world").evaluate((c) => [c.width, c.clientWidth]);
  assert(after[0] < before[0] && after[1] === before[1], JSON.stringify({ before, after }));
  await page.click("#pause");
  await metrics();
  assert.deepEqual(errors, []);
  console.log("Qin audio, HUD, input replay, gold clear, pseudo-localization and budgets passed.");
} finally {
  await browser.close();
}
