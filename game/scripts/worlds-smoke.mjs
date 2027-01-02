import assert from "node:assert/strict";
import { checkMapVisibility } from "./map-visibility.mjs";
import { chromium } from "playwright-core";
import { runnerImport } from "vite";
import { routes, replayCommands } from "./whitebox/checkpoint.mjs";
const {
  module: { freshSave, SAVE_KEY },
} = await runnerImport("./src/core/save.ts");
const {
  module: { getLevelRecord },
} = await runnerImport("./src/core/progress.ts");
const {
  module: { temples, modes },
} = await runnerImport("./src/data/levels/campaign.ts");
const url = new URL(process.env.SMOKE_URL ?? "http://127.0.0.1:5173/");
url.searchParams.set("ui", "dom");
const base = freshSave();
base.language = "zh-CN";
for (const id of temples)
  base.progress.records["normal:" + id] = { ...getLevelRecord(base.progress, "normal", id), bestStars: 1 };
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH ?? "C:/Program Files/Google/Chrome/Application/chrome.exe",
  headless: true,
  args: ["--enable-unsafe-swiftshader"],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.setDefaultTimeout(10000);
const errors = [];
page.on("pageerror", (err) => errors.push(err.message));
page.on("console", (msg) => {
  if (msg.type() === "error") errors.push(msg.text());
});
const photo = async (id) => {
  if (process.env.ART_SHOTS) await page.screenshot({ path: "docs/p6-" + id + ".png" });
};
const read = () => page.evaluate((k) => JSON.parse(localStorage.getItem(k)), SAVE_KEY);
async function load(save) {
  await page.evaluate(([k, s]) => localStorage.setItem(k, JSON.stringify(s)), [SAVE_KEY, save]);
  await page.reload({ waitUntil: "domcontentloaded" });
}
const click = (selector) => page.click(selector);
try {
  await page.addInitScript(() => {
    window.AudioContext = class extends AudioContext {
      createGain() {
        const gain = super.createGain();
        if (!this.meter) {
          this.meter = this.createAnalyser();
          gain.connect(this.meter);
          window.soundProbe = this;
        }
        return gain;
      }
    };
  });
  await page.goto(url.href);
  await page.waitForSelector("#depart");
  await load(base);
  await page.waitForSelector("#depart");
  await page.evaluate(() => document.fonts.ready);
  await photo("hub");
  await click('[data-page="codex"]');
  const portraits = new Set();
  for (const id of temples) {
    await click(`[data-guide="${id}"]`);
    const names = await page.locator(".tactics h3").allTextContents();
    assert.equal(names.length, 4);
    const images = await page.locator(".portrait").evaluateAll(async (nodes) =>
      Promise.all(
        nodes.map(async (node) => {
          await node.decode();
          const c = document.createElement("canvas");
          c.width = c.height = 32;
          const ctx = c.getContext("2d");
          ctx.drawImage(node, 0, 0, 32, 32);
          return ctx.getImageData(0, 0, 32, 32).data.filter((v, i) => i % 4 === 3 && v > 128).length;
        }),
      ),
    );
    assert.equal(images.length, 4);
    assert(
      images.every((n) => n > 90 && n < 980),
      String(images),
    );
    assert(!names.some((n) => n.includes("skins.")));
    names.forEach((n) => portraits.add(n));
    assert((await page.innerText(".site-story")).length > 15);
  }
  assert.equal(portraits.size, 20);
  assert.equal((await read()).temple, "qin");
  await page.locator(".tactics").scrollIntoViewIfNeeded();
  await photo("codex");
  await click('[data-page="route"]');
  const colors = new Set();
  // Exercise every switch in the same renderer, including another visit to Qin.
  for (const id of [...temples, "training", "qin"]) {
    if (id === "training") {
      await click('[data-page="training"]');
      await click('.tablet[data-trial="hammer"]');
      await page.waitForSelector('[data-action="start"]');
    } else {
      await click(`[data-temple="${id}"]`);
      const seed = routes.runs.find((r) => r.id === id && r.difficulty === "normal").seed;
      await page.evaluate((s) => (Math.random = () => s / 4294967295), seed);
    }
    const elapsed = await page.evaluate(async (training) => {
      const t = performance.now();
      document.querySelector(training ? '[data-action="start"]' : "#depart").click();
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      return Math.round(performance.now() - t);
    }, id === "training");
    await page.waitForSelector(`#temple[data-theme="${id}"]`);
    colors.add(
      await page.locator("#temple").evaluate((e) => getComputedStyle(e).getPropertyValue("--banner")),
    );
    await page.waitForFunction(() => {
      const meter = window.soundProbe?.meter;
      if (!meter || window.soundProbe.state !== "running") return false;
      const data = new Float32Array(meter.fftSize);
      meter.getFloatTimeDomainData(data);
      return data.some((v) => Math.abs(v) > 0.0001);
    });
    assert(await page.isVisible("#countdown"));
    await page.waitForSelector("#countdown", { state: "hidden" });
    await page.waitForTimeout(1150);
    await photo(id);
    if (id !== "training") {
      await page.keyboard.press("Tab");
      for (const [width, height] of [
        [1280, 720],
        [844, 390],
        [390, 844],
      ]) {
        await page.setViewportSize({ width, height });
        await checkMapVisibility(page);
      }
      await page.keyboard.press("m");
      assert(await page.isHidden("#atlas .legend"));
      await page.setViewportSize({ width: 1280, height: 720 });
    }
    await page.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
    );
    await click("#pause");
    await page.waitForFunction(() => window.soundProbe.state === "closed");
    if (id === "training") {
      await click('[data-action="court"]:visible');
      await click('[data-page="route"]');
      continue;
    }
    const metrics = await page.innerText("#metrics");
    const [, calls, faces] = metrics.match(/\d+/g).map(Number);
    console.log(id, elapsed, "ms", metrics);
    assert(calls > 0 && calls <= 120 && faces > 0 && faces <= 150000);
    page.once("dialog", (dialog) => dialog.accept());
    await click("#return");
  }
  assert.equal(colors.size, 6);
  assert.equal(
    new Set(routes.runs.map((r) => r.difficulty + ":" + r.id)).size,
    temples.length * modes.length,
  );
  for (const route of routes.runs) {
    const { id, difficulty, seed, steps } = route;
    const step = steps - 5;
    const commands = replayCommands(route).filter(([at]) => at < step);
    await load({
      ...base,
      temple: id,
      mode: difficulty,
      active: { seed, rules: routes.rules, items: [], step, commands },
    });
    await page.waitForSelector(`#temple.${difficulty}[data-theme="${id}"].frenzy`);
    assert.equal(await page.locator("#relic-slot svg").getAttribute("data-relic"), id);
    assert.doesNotMatch(await page.innerText("#effects"), /已获得圣遗物/);
    await click("#resume");
    await page.waitForSelector("#menu:not([hidden])");
    assert.equal(await page.innerText("#heading"), "已通关");
    const { progress, active } = await read();
    assert.equal(active, null);
    const record = progress.records[difficulty + ":" + id];
    assert.equal(record.bestStars, 3);
    assert.equal(record.border, "gold");
    const score =
      difficulty === "challenge"
        ? progress.challengeScores[[routes.rules, id, seed].join(":")]
        : record.bestScore;
    assert.equal(Math.round(score), Math.round(route.score));
    await click("#return");
    await click('[data-page="codex"]');
    assert.equal(await page.locator(".codex .carving").count(), 1);
    assert.equal(await page.locator(".codex .carving").getAttribute("data-relic"), id);
    console.log(difficulty, id, score, "gold");
  }
  assert.deepEqual(errors, []);
  console.log("All themes, audio, codex and restored routes passed.");
} finally {
  await browser.close();
}
