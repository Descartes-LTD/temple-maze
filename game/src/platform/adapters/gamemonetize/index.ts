/**
 * GameMonetize SDK adapter for the `release/gamemonetize` branch.
 *
 * Official HTML5 integration (https://github.com/MonetizeGame/GameMonetize.com-SDK):
 * set `window.SDK_OPTIONS = { gameId, onEvent }`, inject
 * https://api.gamemonetize.com/sdk.js, then call `sdk.showBanner()` at natural
 * breaks. `SDK_GAME_PAUSE` / `SDK_GAME_START` must mute/pause and resume the
 * game; they map to the baseline `host.setAdPaused()` freeze.
 *
 * Confirmed placements (see PLACEMENTS below):
 *   - runStart: before every campaign expedition (the ad gate in TempleApp)
 *   - runResult: on the result screen of a cleared/failed run
 *   - abandon / restart: no ad
 * Training, replays, `?mode=lab` and `?mode=2d` never call this adapter.
 * The SDK applies its own frequency cap; no extra timer is added here.
 */
import type { PlatformAdapter, PlatformHost, RunEndReason } from "../../types";

const SDK_URL = "https://api.gamemonetize.com/sdk.js";
const SDK_SCRIPT_ID = "gamemonetize-sdk";
/** Resolve init after SDK_READY; if blocked/slow, boot the game without ads. */
const INIT_TIMEOUT_MS = 4000;
/** If showBanner() has not started an ad within this window, let the run proceed. */
const AD_START_GRACE_MS = 600;
/** If a started ad never reports SDK_GAME_START, release the freeze anyway. */
const AD_MAX_WAIT_MS = 60_000;

/** Placement policy in one place; edit here to change ad breaks. */
const PLACEMENTS = {
  runStart: true,
  runResult: true,
  abandon: false,
  restart: false,
} as const;

interface SdkEvent {
  name?: string;
  reason?: string;
}
interface GamemonetizeSdk {
  showBanner?: () => void;
  rewardedReady?: () => boolean;
}
interface GamemonetizeWindow extends Window {
  SDK_OPTIONS?: { gameId?: string; onEvent?: (event: SdkEvent) => void };
  sdk?: GamemonetizeSdk;
}

let host: PlatformHost | undefined;
let initResolve: (() => void) | undefined;
let startWaiter: { onPause: () => void; onStart: () => void } | undefined;

function finishInit() {
  const resolve = initResolve;
  initResolve = undefined;
  resolve?.();
}

function onEvent(event: SdkEvent) {
  switch (event.name) {
    case "SDK_READY":
      finishInit();
      break;
    case "SDK_GAME_PAUSE":
      host?.setAdPaused(true);
      startWaiter?.onPause();
      break;
    case "SDK_GAME_START":
      host?.setAdPaused(false);
      startWaiter?.onStart();
      break;
    default:
      // SDK_REWARDED_* / ad status events: rewarded ads are not enabled yet.
      break;
  }
}

function currentSdk(): GamemonetizeSdk | undefined {
  return (window as GamemonetizeWindow).sdk;
}

function showBanner() {
  const sdk = currentSdk();
  if (typeof sdk?.showBanner !== "function") return;
  try {
    sdk.showBanner();
  } catch (error) {
    console.warn("[gamemonetize] showBanner failed", error);
  }
}

/**
 * Start-gate used by `runStart`: call showBanner() and resolve when the game
 * may proceed. Ads that start quickly are awaited until SDK_GAME_START; if no
 * ad starts within the grace window (frequency cap, no fill, blocked), the run
 * proceeds immediately. Ads that start later still freeze the game through
 * SDK_GAME_PAUSE and resume through SDK_GAME_START.
 */
function waitForAdGate(): Promise<void> {
  if (typeof currentSdk()?.showBanner !== "function") return Promise.resolve();
  return new Promise<void>((resolve) => {
    let started = false;
    let settled = false;
    let grace = 0;
    let hard = 0;
    let waiter: { onPause: () => void; onStart: () => void };
    const finish = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(grace);
      window.clearTimeout(hard);
      if (startWaiter === waiter) startWaiter = undefined;
      resolve();
    };
    waiter = {
      onPause: () => {
        started = true;
        window.clearTimeout(grace);
      },
      onStart: () => {
        if (started) finish();
      },
    };
    startWaiter = waiter;
    grace = window.setTimeout(() => {
      if (!started) finish();
    }, AD_START_GRACE_MS);
    hard = window.setTimeout(() => {
      if (started) host?.setAdPaused(false);
      finish();
    }, AD_MAX_WAIT_MS);
    try {
      currentSdk()!.showBanner!();
    } catch {
      finish();
    }
  });
}

const adapter: PlatformAdapter = {
  id: "gamemonetize",
  init(hostArg) {
    host = hostArg;
    const w = window as GamemonetizeWindow;
    if (typeof w.sdk?.showBanner === "function") return Promise.resolve();
    return new Promise<void>((resolve) => {
      let done = false;
      let timer = 0;
      const finish = () => {
        if (done) return;
        done = true;
        window.clearTimeout(timer);
        if (initResolve === finish) initResolve = undefined;
        resolve();
      };
      initResolve = finish;
      w.SDK_OPTIONS = { gameId: __PORTAL__.gameId, onEvent };
      const existing = document.getElementById(SDK_SCRIPT_ID);
      if (existing) {
        if (typeof w.sdk?.showBanner === "function") finish();
        else existing.addEventListener("load", finish, { once: true });
      } else {
        const script = document.createElement("script");
        script.id = SDK_SCRIPT_ID;
        script.src = SDK_URL;
        script.async = true;
        script.onload = () => {
          if (typeof w.sdk?.showBanner === "function") finish();
        };
        script.onerror = finish;
        document.head.appendChild(script);
      }
      timer = window.setTimeout(finish, INIT_TIMEOUT_MS);
    });
  },
  ready() {
    // No explicit "game loading finished" call in this SDK; SDK_READY is handled in init().
  },
  async runStart() {
    if (!PLACEMENTS.runStart) return;
    await waitForAdGate();
  },
  runEnd({ reason }: { reason: RunEndReason }) {
    const show =
      reason === "result"
        ? PLACEMENTS.runResult
        : reason === "abandon"
          ? PLACEMENTS.abandon
          : PLACEMENTS.restart;
    if (show) showBanner();
  },
};

export default adapter;
