import { chromium } from "playwright-core";
import assert from "node:assert/strict";

const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH ?? "C:/Program Files/Google/Chrome/Application/chrome.exe",
  headless: true,
  args: ["--enable-unsafe-swiftshader"],
});
const ids = ["walk", "quiet", "doll", "tools", "hammer", "craft", "relic", "escape"];
async function exercise(touch, landscape = false) {
  const page = await browser.newPage({
    viewport: landscape
      ? { width: 844, height: 390 }
      : touch
        ? { width: 390, height: 844 }
        : { width: 1280, height: 720 },
    hasTouch: touch,
  });
  page.setDefaultTimeout(4000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const cdp = await page.context().newCDPSession(page);
  const click = (selector) => (touch ? page.tap(selector) : page.click(selector));
  const save = () => page.evaluate(() => JSON.parse(localStorage.getItem("temple-maze.save")));
  const advance = (ms) => page.clock.fastForward(ms);
  const action = (a) => click(`[data-action="${a}"]:visible`);
  const tile = () => page.getAttribute("#temple", "data-tile");
  const use = async () => {
    if (touch) await click("#slots [data-slot='0']");
    else await page.keyboard.press("1");
    await advance(40);
  };
  const swing = async () => {
    if (touch) await click("#mallet");
    else await page.keyboard.press("e");
    await advance(60);
  };
  const move = async (dir, tiles) => {
    const key = { up: "w", down: "s", left: "a", right: "d" }[dir];
    if (touch) {
      const rect = await page.locator(`[data-dir="${dir}"]`).boundingBox();
      await cdp.send("Input.dispatchTouchEvent", {
        type: "touchStart",
        touchPoints: [{ x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 }],
      });
    } else await page.keyboard.down(key);
    await advance(450 * tiles);
    if (touch) await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    else await page.keyboard.up(key);
    await advance(50);
  };
  const open = async (id) => {
    await click(`.tablet[data-trial="${id}"]`);
    await action("start");
    if (id !== "craft") {
      assert(await page.isVisible("#countdown"));
      await advance(3000);
    }
    await advance(40);
    assert(await page.isHidden("#countdown"));
  };

  try {
    await page.clock.install({ time: new Date("2026-02-01T10:00:00Z") });
    const domUrl = new URL(process.env.SMOKE_URL ?? "http://127.0.0.1:5173/");
    domUrl.searchParams.set("ui", "dom");
    await page.goto(domUrl.href, { waitUntil: "networkidle" });
    await page.clock.pauseAt(new Date("2026-02-01T10:01:00Z"));
    assert(await page.isVisible(".recommend"));
    if (touch) await click("#locale");
    await click(".recommend");
    assert.equal(await page.locator(".tablet").count(), 8);
    assert(await page.evaluate(() => document.querySelector("#sanctuary").scrollWidth <= innerWidth));
    const initial = await save();
    await open("relic");
    await click("#pause");
    await action("language");
    await action("language");
    await action("start");
    await action("court");
    assert.deepEqual(await save(), initial);
    for (const [i, id] of ids.entries()) {
      await open(id);
      assert(await page.isHidden(".stats"));
      if (id === "walk") {
        await move("up", 4);
        await move("right", 4);
        await move("down", 6);
      } else if (id === "quiet") {
        await move("up", 4);
        assert.equal(await tile(), "5,8");
        await use();
        await move("up", 8);
      } else if (id === "doll") {
        await advance(3500);
        assert.equal(await tile(), "6,2");
        await move("left", 2);
        await move("up", 2);
      } else if (id === "tools") {
        await use();
        await action("next");
        await use();
        await move("down", 1);
        await advance(5500);
        await action("next");
        await action("reset");
        await use();
        await advance(4400);
        await action("next");
        await use();
      } else if (id === "hammer") {
        await use();
        await move("up", 1);
        await swing();
        await advance(6200);
      } else if (id === "craft") {
        for (let j = 0; j < 8; j++) await action("practice");
      } else if (id === "relic") {
        await move("up", 2);
        await move("left", 1);
        await swing();
      } else {
        await move("up", 6);
        await action("next");
        await move("up", 2);
        await advance(20000);
        assert(await page.isHidden("#menu"));
        assert(await page.isHidden("#lesson-menu"));
        await move("up", 2);
        await move("right", 4);
      }
      await page.waitForSelector("#lesson-title:visible");
      assert.match(await page.innerText("#lesson-title"), /✓/, id);
      if (i === 0) {
        await action("replay");
        await action("start");
        await advance(40);
        assert.equal(await tile(), "2,6");
      }
      await action("court");
      const expected = structuredClone(initial);
      expected.progress.trainingCompleted.fill(true, 0, i + 1);
      assert.deepEqual(await save(), expected);
      assert.equal(await page.locator(".tablet.finished").count(), i + 1);
    }
    await page.reload({ waitUntil: "networkidle" });
    assert(await page.isHidden(".recommend"));
    await click(".tabs [data-page=training]");
    assert.equal(await page.locator(".tablet.finished").count(), 8);
    await click("[data-page=settings]");
    page.once("dialog", (d) => d.accept());
    await click("#reset-training");
    assert.deepEqual(await save(), initial);
    await click(".tabs [data-page=route]");
    await click("#depart");
    await advance(100);
    assert(await page.isVisible(".stats"));
    assert(await page.isHidden("#lesson"));
    assert((await save()).active);
    assert.deepEqual(errors, []);
    console.log(
      landscape ? "Landscape touch / Chinese" : touch ? "Portrait touch / Chinese" : "Keyboard / English",
      "passed all eight trials and save isolation.",
    );
  } catch (e) {
    console.error(await tile(), (await page.innerText("body")).slice(0, 750), errors);
    throw e;
  } finally {
    await page.close();
  }
}
try {
  await exercise(false);
  await exercise(true);
  await exercise(true, true);
} finally {
  await browser.close();
}
