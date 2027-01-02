// Campaign/save-flow smoke. Exercises a normal Qin-I input route from the last
// checkpoint, then checks enter/refresh/abandon, failure preserving records,
// unlock, crafting, touch input and the challenge same-seed retry path.
import assert from "node:assert/strict";
import { chromium } from "playwright-core";

const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH ?? "C:/Program Files/Google/Chrome/Application/chrome.exe",
  headless: true,
  args: ["--enable-unsafe-swiftshader"],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, hasTouch: true });
page.setDefaultTimeout(5000);
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
const key = "temple-maze.save";
const read = () => page.evaluate((k) => JSON.parse(localStorage.getItem(k)), key);
const reload = async () => {
  await page.reload({ waitUntil: "networkidle" });
};
const click = (selector) => page.click(selector);
const total = (items) => items.reduce((sum, item) => sum + item.count, 0);

// Real Normal I input, one tile per 27 frames. Resume from the last edge.
// The checkpoint contains no positions, scores, rewards or completion flags.
const route =
  "RRRRUUUDDDRRRRRRRRDDDDLLLLUUUDDDLRDDLLLLUUUUUUUUUUUURRRRDDDDLLLRRRDLLLLUUUUUUUURRRLLLUUUULLLLDDDDDDDDDDDDLLLLUUUUUUUULLLLDDDDRRRLLLDDDDRRRRRRRRRRRRUUUUUUUULLLLUUUULLLLUUUULLLLDDDDDDDUUUUU4DUUUU4DUUUURRRLRRRRRRDDUUDDDDRRRRDDDUUUUUUURRRLLLDDDDLLLLLLLLUUUDDUUURRRRDDDDDDDDDDDDRRRRRRRRRRRRDUUUUUUUUDUDDUUDDDLLLRRRDDDDDDDUUUUUUDDDLLLLLLLLUUUUUUUUUUUUU";
const directions = { U: "up", D: "down", L: "left", R: "right" };
const active = { seed: 7, rules: "0.8", items: [], step: 0, commands: [] };
for (const ch of route) {
  const d = directions[ch];
  if (!d) {
    active.commands.push([active.step, ["cast", Number(ch) - 1, null]]);
    continue;
  }
  active.commands.push([active.step, ["press", d]]);
  active.step += 24;
  active.commands.push([active.step, ["release", d]]);
  active.step += 3;
}
active.step -= 3;
try {
  await page.clock.install();
  const domUrl = new URL(process.env.SMOKE_URL ?? "http://127.0.0.1:5173/");
  domUrl.searchParams.set("ui", "dom");
  await page.goto(domUrl.href, { waitUntil: "networkidle" });
  await page.waitForSelector("#depart");
  assert.equal(await page.innerText("#depart"), "Depart ›");
  assert.equal(await page.locator(".site:disabled").count(), 4);
  assert.equal(await page.locator(".modes button:disabled").count(), 2);
  for (const [width, height] of [
    [390, 844],
    [844, 390],
  ]) {
    await page.setViewportSize({ width, height });
    for (const lang of ["en", "zh-CN"]) {
      await click('[data-page="route"]');
      assert((await page.innerText(".temple-info")).length > 5);
      await click('[data-page="codex"]');
      assert.equal(await page.locator(".codex article").count(), 16);
      assert.equal(await page.locator(".tactics .guard-mark").count(), 4);
      assert(
        await page.evaluate(() => {
          const cards = [...document.querySelectorAll(".codex article")];
          const label = cards.at(-1).querySelector("h3");
          label.textContent += " LongGuardianNameForLocalizationTesting".repeat(2);
          return (
            document.querySelector("#sanctuary").scrollWidth <= innerWidth &&
            cards.every((el) => el.scrollWidth <= el.clientWidth)
          );
        }),
        lang + " " + width,
      );
      await click("#locale");
    }
  }
  await page.setViewportSize({ width: 1280, height: 720 });
  await click("#locale");
  await reload();
  assert.equal(await page.innerText("#depart"), "开始出征 ›");
  await click('[data-page="codex"]');
  assert.equal(await page.locator(".codex article").count(), 16);
  await click('[data-page="route"]');
  await page.clock.pauseAt(new Date((await page.evaluate(() => Date.now())) + 5000));
  await click("#depart");
  const checkReady = async (n) => {
    assert.equal(await page.innerText("#ready-digit"), String(n));
    assert.equal(await page.innerText("#clock"), "00:00");
    const box = await page.locator("#countdown").boundingBox();
    const { width, height } = page.viewportSize();
    assert(box && Math.abs(box.x + box.width / 2 - width / 2) < 1);
    assert(Math.abs(box.y + box.height / 2 - height / 2) < 1);
  };
  const startTile = await page.getAttribute("#temple", "data-tile");
  await checkReady(3);
  await page.keyboard.press("a");
  await page.keyboard.press("e");
  await page.clock.fastForward(1000);
  await checkReady(2);
  await click("#pause");
  assert(await page.isHidden("#countdown"));
  assert.equal((await read()).active.step, 0);
  assert.deepEqual((await read()).active.commands, []);
  await page.clock.fastForward(5000);
  await click("#resume");
  await checkReady(2);
  await page.clock.fastForward(1000);
  await checkReady(1);
  await page.keyboard.down("w");
  await page.clock.fastForward(990);
  await checkReady(1);
  assert.equal(await page.getAttribute("#temple", "data-tile"), startTile);
  await page.clock.fastForward(20);
  assert(await page.isHidden("#countdown"));
  await page.clock.fastForward(470);
  await page.keyboard.up("w");
  await click("#pause");
  const tile = await page.getAttribute("#temple", "data-tile");
  const first = await read();
  assert(first.active.step > 0 && first.active.step <= 30 && first.discovered.length);
  assert.deepEqual(first.active.commands[0], [0, ["press", "up"]]);
  await page.clock.resume();
  await reload();
  assert(await page.isVisible("#resume"));
  assert.equal(await page.getAttribute("#temple", "data-tile"), tile);
  assert.equal((await read()).active.seed, first.active.seed);
  await click("#resume");
  assert(await page.isHidden("#countdown"));
  await page.keyboard.press("Shift+1");
  await page.clock.fastForward(100);
  assert(await page.isDisabled("[data-slot='0']"));
  await click("#pause");
  page.once("dialog", (dialog) => dialog.accept());
  await click("#return");
  assert.equal((await read()).active, null);
  assert.equal((await read()).locker.length, 0);
  const loadInputs = async (checkpoint) => {
    await page.evaluate(
      ([k, active]) => {
        const s = JSON.parse(localStorage.getItem(k));
        s.active = active;
        localStorage.setItem(k, JSON.stringify(s));
      },
      [key, checkpoint],
    );
    await reload();
  };
  await loadInputs(active);
  await click("#resume");
  await page.clock.fastForward(120);
  await page.waitForSelector("#menu:not([hidden])");
  assert.equal(await page.innerText("#heading"), "已通关");
  const completed = await read();
  assert.equal(completed.progress.records["normal:qin"].bestScore, 2680);
  assert.equal(total(completed.locker), 6);
  assert.equal(completed.active, null);
  await click("#return");
  assert(await page.isEnabled('[data-temple="inca"]'));
  // Stop one tile short. The guardians catch the player in frenzy.
  await loadInputs({ ...active, step: active.step - 27, commands: active.commands.slice(0, -2) });
  await click("#resume");
  await page.clock.fastForward(60000);
  await page.waitForSelector("#menu:not([hidden])");
  assert.equal(await page.innerText("#heading"), "失败");
  assert.deepEqual((await read()).progress, completed.progress);
  assert.deepEqual((await read()).locker, completed.locker);
  await click("#return");
  await click('[data-page="workshop"]');
  await click('[data-from="locker"]');
  await reload();
  assert.equal(total((await read()).pack), 1);
  await click("#depart");
  await page.waitForSelector("[data-slot='0']:enabled");
  await click("#pause");
  page.once("dialog", (dialog) => dialog.accept());
  await click("#retry");
  await checkReady(3);
  assert.equal(total((await read()).locker), 5);
  assert.equal((await read()).active.items.length, 0);
  await click("#pause");
  page.once("dialog", (dialog) => dialog.accept());
  await click("#return");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.tap('[data-page="workshop"]');
  await page.tap('[data-from="locker"]');
  assert.equal(total((await read()).pack), 1);
  assert(await page.evaluate(() => document.querySelector("#sanctuary").scrollWidth <= innerWidth));
  // A pre-update checkpoint should restore its original loadout for a new run.
  await page.evaluate((k) => {
    const s = JSON.parse(localStorage.getItem(k));
    const items = ["speed", "lightFoot", "smoke", "phase", "trap"].map((type) => ({
      type,
      grade: 0,
      count: 1,
    }));
    s.pack = [];
    s.active = { seed: 7, rules: "0.7", items, step: 0, commands: [] };
    localStorage.setItem(k, JSON.stringify(s));
  }, key);
  await reload();
  assert.equal((await read()).active, null);
  assert.equal((await read()).pack.length, 5);
  await page.tap("#depart");
  await checkReady(3);
  const before = await page.innerText("#effects");
  const slot = await page.locator('[data-slot="1"]').boundingBox();
  await page.touchscreen.tap(slot.x + slot.width / 2, slot.y + slot.height / 2);
  await page.keyboard.press("Shift+1");
  assert.equal(await page.innerText("#effects"), before);
  await page.clock.fastForward(3100);
  assert(await page.isHidden("#countdown"));
  await page.waitForSelector("#slots small");
  assert.deepEqual(await page.locator("#slots small").allTextContents(), [
    "加速",
    "轻盈",
    "烟雾",
    "虚化",
    "陷阱",
  ]);
  const colors = await page
    .locator("#slots svg")
    .evaluateAll((icons) => icons.map((i) => getComputedStyle(i).color));
  assert.equal(new Set(colors).size, 5);
  assert(
    await page
      .locator("#slots small")
      .evaluateAll((labels) => labels.every((l) => l.scrollWidth <= l.clientWidth)),
  );
  await page.tap('[data-slot="1"]');
  await page.clock.fastForward(100);
  assert.match(await page.innerText("#effects"), /轻盈 -50%/);
  await page.clock.fastForward(5100);
  assert.doesNotMatch(await page.innerText("#effects"), /轻盈/);
  await click("#pause");
  page.once("dialog", (dialog) => dialog.accept());
  await click("#return");
  // Use a separate unlocked profile to cover the late-game controls.
  await page.evaluate((k) => {
    const s = JSON.parse(localStorage.getItem(k));
    for (const id of ["inca", "egypt", "angkor", "atlantis"])
      s.progress.records["normal:" + id] = s.progress.records["normal:qin"];
    s.progress.challengeScores["0.8:qin:0"] = 7800;
    s.progress.challengeScores["0.7:qin:0"] = 8100;
    s.pack = [{ type: "trap", grade: 0, count: 1 }];
    s.locker = [{ type: "trap", grade: 0, count: 2 }];
    localStorage.setItem(k, JSON.stringify(s));
  }, key);
  await page.setViewportSize({ width: 844, height: 390 });
  await reload();
  await click('[data-page="workshop"]');
  await click('[data-recipe="0"]');
  assert.deepEqual((await read()).locker, [{ type: "trap", grade: 1, count: 1 }]);
  assert.deepEqual((await read()).pack, []);
  await click('[data-mode="challenge"]');
  await click('[data-page="route"]');
  for (const [i, id] of ["qin", "inca", "egypt", "angkor", "atlantis"].entries()) {
    await click(`[data-temple="${id}"]`);
    assert((await page.innerText(".depart")).includes(String(525 + 5 * i)));
  }
  await click('[data-page="history"]');
  assert.equal(await page.locator('[data-seed="0"]').count(), 1);
  assert((await page.innerText("#sanctuary")).includes("8100"));
  await click('[data-seed="0"]');
  assert.equal((await read()).active.seed, 0);
  assert.equal(await page.innerText("#mode"), "挑战");
  await click("#pause");
  page.once("dialog", (dialog) => dialog.accept());
  await click("#retry");
  await checkReady(3);
  assert.equal((await read()).active.seed, 0);
  assert.equal((await read()).progress.challengeScores["0.8:qin:0"], 7800);
  assert.deepEqual(errors, []);
  console.log(
    "Campaign passed: refresh, discard, 2680-point clear, failure, unlock, crafting, touch and challenge retry.",
  );
} finally {
  await browser.close();
}
