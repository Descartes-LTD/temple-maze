// Portal build smoke for release branches.
//
// Serves dist under a sub-path (`/portal/`), stubs the portal SDK with a fake
// implementation, boots the game, starts a first expedition and checks:
//   - every local asset under the sub-path resolves (no root-absolute 404s)
//   - the SDK script is requested, init runs, no console/page errors
//   - activating "Depart" through the accessible Pixi button goes through the
//     runStart ad gate and the run starts
//   - when the SDK host is blocked the game still boots and starts a run
//
// Requires `game/portal.config.json`, a portal build in dist (pnpm build) and
// Chrome (CHROME_PATH). Run from game/:  node scripts/portal-smoke.mjs
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { createReadStream, existsSync, readFileSync, statSync } from "node:fs";
import { extname, normalize, resolve, sep } from "node:path";
import { chromium } from "playwright-core";

const configFile = "portal.config.json";
if (!existsSync(configFile)) {
  console.error("portal-smoke: missing game/portal.config.json (baseline builds have no SDK to smoke)");
  process.exit(1);
}
const portal = JSON.parse(readFileSync(configFile, "utf8"));
if (!portal.platform || portal.platform === "none") {
  console.error("portal-smoke: portal.config.json has no platform");
  process.exit(1);
}
const DIST = resolve("dist");
const PREFIX = "/portal/";
if (!existsSync(resolve(DIST, "index.html"))) {
  console.error("portal-smoke: missing dist/index.html; run pnpm build first");
  process.exit(1);
}

/** Minimal fake SDKs: one script per known portal host, recording calls on window.__portalCalls. */
const SDK_MOCKS = {
  "api.gamemonetize.com": `
    window.__portalCalls = window.__portalCalls || [];
    window.__portalCalls.push("sdk-script");
    const emit = (name, extra) => {
      const opts = window.SDK_OPTIONS || {};
      if (typeof opts.onEvent === "function") opts.onEvent(Object.assign({ name }, extra || {}));
    };
    window.sdk = {
      showBanner() {
        window.__portalCalls.push("sdk-showBanner");
        emit("SDK_GAME_PAUSE");
        setTimeout(() => emit("SDK_GAME_START"), 60);
      },
      rewardedReady() { return false; },
      showRewarded() { return Promise.resolve({ rewarded: false, reason: "disabled" }); },
    };
    setTimeout(() => emit("SDK_READY"), 0);
  `,
  "cdn.y8.com": `
    window.__portalCalls = window.__portalCalls || [];
    window.__portalCalls.push("sdk-script");
    const sdk = {
      init(app, ads) {
        window.__portalCalls.push("sdk-init:" + ((app && app.appId) || ""));
        window.__portalAdConfig = ads || null;
      },
      onAuth() {},
      getUser() { return null; },
      getToken() { return null; },
      showAd(options) {
        const type = (options && options.type) || "unknown";
        window.__portalCalls.push("sdk-showAd:" + type);
        try { options && options.beforeAd && options.beforeAd(); } catch {}
        try { options && options.afterAd && options.afterAd(); } catch {}
        try {
          options && options.adBreakDone && options.adBreakDone({
            breakType: type,
            breakName: options && options.name,
            breakFormat: type === "reward" ? "reward" : "interstitial",
            breakStatus: "noAdPreloaded",
          });
        } catch {}
        return Promise.resolve();
      },
    };
    window.y8 = {
      sdk: () => sdk,
      emitReadyEvent() { window.dispatchEvent(new Event("y8sdk.ready")); },
    };
    setTimeout(() => window.y8.emitReadyEvent(), 0);
  `,
};
const sdkHosts =
  portal.sdkHosts ?? (portal.platform === "gamemonetize" ? ["api.gamemonetize.com"] : portal.platform === "y8" ? ["cdn.y8.com"] : []);
for (const host of sdkHosts) {
  if (!SDK_MOCKS[host]) {
    console.error(`portal-smoke: no fake SDK for host ${host}; add one to scripts/portal-smoke.mjs`);
    process.exit(1);
  }
}

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webmanifest": "application/manifest+json",
  ".txt": "text/plain; charset=utf-8",
  ".woff2": "font/woff2",
  ".json": "application/json",
};
const server = createServer((req, res) => {
  const url = new URL(req.url ?? "/", "http://127.0.0.1");
  if (!url.pathname.startsWith(PREFIX)) {
    res.writeHead(404, { "content-type": "text/plain" });
    res.end("not found");
    return;
  }
  let rel = decodeURIComponent(url.pathname.slice(PREFIX.length));
  if (!rel || rel.endsWith("/")) rel += "index.html";
  const file = resolve(DIST, normalize(rel));
  if (!file.startsWith(DIST + sep) || !existsSync(file) || !statSync(file).isFile()) {
    res.writeHead(404, { "content-type": "text/plain" });
    res.end("not found");
    return;
  }
  res.writeHead(200, { "content-type": MIME[extname(file)] ?? "application/octet-stream" });
  createReadStream(file).pipe(res);
});
await new Promise((resolveReady) => server.listen(0, "127.0.0.1", resolveReady));
const origin = `http://127.0.0.1:${server.address().port}`;
const url = origin + PREFIX;

const chrome = process.env.CHROME_PATH ?? "C:/Program Files/Google/Chrome/Application/chrome.exe";
if (!existsSync(chrome)) {
  server.close();
  console.error(`portal-smoke: Chrome not found at ${chrome}; set CHROME_PATH`);
  process.exit(1);
}

async function runCase({ blockSdk }) {
  const browser = await chromium.launch({
    executablePath: chrome,
    headless: true,
    args: ["--enable-unsafe-swiftshader"],
  });
  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const page = await context.newPage();
    const errors = [];
    const external = [];
    const localFailures = [];
    page.on("pageerror", (error) => errors.push("pageerror: " + error.message));
    page.on("console", (message) => {
      if (message.type() !== "error") return;
      if (/Failed to load resource|net::ERR/.test(message.text())) return;
      errors.push("console: " + message.text());
    });
    page.on("response", (response) => {
      const target = response.url();
      if (target.startsWith(origin) && response.status() >= 400) {
        localFailures.push(response.status() + " " + target.slice(origin.length));
      }
    });
    await page.route("**/*", async (route) => {
      const target = new URL(route.request().url());
      if (target.origin === origin) return route.continue();
      const host = target.hostname;
      if (sdkHosts.includes(host)) {
        if (blockSdk) return route.abort();
        return route.fulfill({ status: 200, contentType: "application/javascript", body: SDK_MOCKS[host] });
      }
      external.push(target.href);
      return route.abort();
    });
    const started = Date.now();
    await page.goto(url, { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => document.getElementById("pixi-ui")?.style.display === "block", null, {
      timeout: 15000,
    });
    const bootMs = Date.now() - started;
    assert.equal(
      await page.evaluate(() => document.querySelectorAll("#atlas,#pad,#slots,#menu,#lesson,#bench,#sanctuary,.glass").length),
      0,
      "legacy DOM interface nodes are still in the page",
    );
    assert.equal(
      await page.evaluate(() => "__pixiHub" in window || "__pixiHud" in window || "__temple" in window),
      false,
      "test bridges leaked into the production build",
    );
    // Drive the real Pixi hub through its native accessibility buttons.
    const depart = page.getByRole("button", { name: /^(?:Depart|开始出征)/ }).first();
    await depart.waitFor({ state: "attached", timeout: 15000 });
    await depart.focus();
    await page.keyboard.press("Enter");
    await page.waitForFunction(() => document.getElementById("pixi-ui")?.style.display === "none", null, {
      timeout: 15000,
    });
    await page.getByRole("button", { name: /^(?:Pause|暂停)$/ }).first().waitFor({ state: "attached", timeout: 15000 });
    if (!blockSdk) {
      await page.waitForFunction(
        () => (window.__portalCalls ?? []).some((call) => /^sdk-show/.test(call)),
        null,
        { timeout: 15000 },
      );
    }
    await page.waitForTimeout(300);
    const calls = await page.evaluate(() => window.__portalCalls ?? []);
    return { errors, external, localFailures, calls, bootMs };
  } finally {
    await browser.close();
  }
}

try {
  const mocked = await runCase({ blockSdk: false });
  assert.deepEqual(mocked.errors, [], "page errors: " + JSON.stringify(mocked.errors));
  assert.deepEqual(mocked.localFailures, [], "local 404s: " + JSON.stringify(mocked.localFailures));
  assert.deepEqual(mocked.external, [], "unexpected external requests: " + JSON.stringify(mocked.external));
  assert(mocked.calls.includes("sdk-script"), "SDK script was not requested: " + JSON.stringify(mocked.calls));
  if (portal.platform === "y8") {
    const init = mocked.calls.find((call) => call.startsWith("sdk-init:"));
    assert(init, "Y8 init was not called: " + JSON.stringify(mocked.calls));
    assert.equal(init, "sdk-init:" + portal.appId, "Y8 appId mismatch");
  }
  const show = mocked.calls.filter((call) => /^sdk-show/.test(call));
  assert(show.length > 0, "no ad call after departing: " + JSON.stringify(mocked.calls));
  console.log(`portal-smoke: ${portal.platform} mocked SDK passed (boot ${mocked.bootMs} ms, calls ${JSON.stringify(mocked.calls)})`);

  const blocked = await runCase({ blockSdk: true });
  assert.deepEqual(blocked.errors, [], "page errors with blocked SDK: " + JSON.stringify(blocked.errors));
  assert.deepEqual(blocked.localFailures, [], "local 404s with blocked SDK: " + JSON.stringify(blocked.localFailures));
  console.log(`portal-smoke: ${portal.platform} blocked-SDK fallback passed (boot ${blocked.bootMs} ms)`);
} finally {
  server.close();
}
