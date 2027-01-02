import { chromium } from "playwright-core";

const url = process.env.SMOKE_URL ?? "http://127.0.0.1:5173/";
const executablePath =
  process.env.CHROME_PATH ??
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";

const browser = await chromium.launch({
  executablePath,
  headless: true,
  args: ["--disable-gpu"],
});
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
const errors = [];
const failures = [];
const check = (condition, message) => {
  if (!condition) failures.push(message);
};
page.on("pageerror", (error) => errors.push(`pageerror: ${String(error)}`));
page.on("console", (message) => {
  if (message.type() === "error") errors.push(`console: ${message.text()}`);
});

const debugUrl = new URL(url);
debugUrl.searchParams.set("mode", "2d");
debugUrl.searchParams.set("ui", "dom");
await page.goto(debugUrl.href, { waitUntil: "networkidle" });
await page.waitForSelector("#tm-canvas");
await page.waitForTimeout(300);

const initial = {
  title: await page.title(),
  status: await page.locator("#tm-status").textContent(),
  playerTile: await page.locator("#tm-player-tile").textContent(),
  seed: await page.locator("#tm-seed").textContent(),
  items: await page.locator("#tm-items").textContent(),
};

let movedTile = initial.playerTile;
for (const key of ["ArrowUp", "ArrowLeft", "ArrowRight", "ArrowDown"]) {
  await page.keyboard.down(key);
  await page.waitForTimeout(350);
  await page.keyboard.up(key);
  await page.waitForTimeout(350);
  movedTile = await page.locator("#tm-player-tile").textContent();
  if (movedTile !== initial.playerTile) break;
}
check(movedTile !== initial.playerTile, "player should move with held direction input");

const screenshot = process.env.SMOKE_SCREENSHOT;
if (screenshot) await page.screenshot({ path: screenshot, fullPage: false });

await page.selectOption("#tm-language", "zh-CN");
await page.waitForTimeout(250);
const zhTitle = await page.title();
const zhStatus = await page.locator("#tm-status").textContent();
const zhGuardians = await page.locator("#tm-guardians").textContent();
check(zhStatus !== initial.status, "status label should switch to Chinese");

await page.selectOption("#tm-language", "en");
await page.waitForTimeout(250);

await page.selectOption("#tm-difficulty", "challenge");
await page.waitForTimeout(350);
const challengeSeed1 = await page.locator("#tm-seed").textContent();
const challengeStatus = await page.locator("#tm-status").textContent();
const challengeTile1 = await page.locator("#tm-player-tile").textContent();

await page.click("#tm-retry-seed");
await page.waitForTimeout(350);
const challengeSeed2 = await page.locator("#tm-seed").textContent();
const challengeTile2 = await page.locator("#tm-player-tile").textContent();
check(challengeSeed1 === challengeSeed2, "Retry same seed should keep the challenge seed");
check(challengeTile1 === challengeTile2, "Retry same seed should keep the same maze start");

await page.click("#tm-new-run");
await page.waitForTimeout(350);
const challengeSeed3 = await page.locator("#tm-seed").textContent();
const challengeTile3 = await page.locator("#tm-player-tile").textContent();
check(challengeSeed3 !== challengeSeed2, "New run should choose a fresh challenge seed");
const challengeScreenshot = process.env.SMOKE_CHALLENGE_SCREENSHOT;
if (challengeScreenshot) await page.screenshot({ path: challengeScreenshot, fullPage: false });

// Skip wall time, letting the app advance its own fixed simulation clock.
await page.clock.install();
await page.reload({ waitUntil: "networkidle" });
for (const [button, expected] of [["clear", "Cleared"], ["fail", "Failed"]]) {
  await page.click(`#tm-replay-${button}`);
  await page.clock.fastForward(1500);
  await page.keyboard.press("ArrowUp");
  await page.evaluate(() => window.dispatchEvent(new Event("blur")));
  await page.clock.fastForward(50);
  const paused = await page.locator("#tm-time").textContent();
  await page.clock.fastForward(5000);
  check(paused === await page.locator("#tm-time").textContent(), "blur should pause replay time");
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await page.clock.fastForward(41000);
  await page.waitForSelector("#tm-result:not(.hidden)", { timeout: 3000 });
  const summary = await page.locator(".tm-result-line").textContent();
  check(summary.includes(expected) && summary.includes("5490"), `unexpected replay result: ${summary}`);
}
await page.keyboard.press("r");
await page.clock.fastForward(100);
check(await page.locator("#tm-hammer").isEnabled(), "restart should restore manual controls");

console.log(
  JSON.stringify(
    {
      initial,
      movedTile,
      zhTitle,
      zhStatus,
      zhGuardians,
      challengeSeed1,
      challengeSeed2,
      challengeSeed3,
      challengeStatus,
      challengeTile1,
      failures,
      errors,
    },
    null,
    2,
  ),
);

if (errors.length > 0 || failures.length > 0) process.exitCode = 1;
await browser.close();
