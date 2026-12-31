/**
 * Y8 SDK adapter for the `release/y8` branch.
 *
 * Official Y8 SDK 2.0 (https://storage-direct.y8.com/gintaras/html5/minimal_sdk_dev/):
 * load https://cdn.y8.com/minimal-sdk/2-0/y8.min.js, wait for `y8sdk.ready`,
 * then `y8.sdk().init({ appId, autoLogin }, { gameId, preloadAdBreaks })`.
 * `showAd({ type, name, beforeAd, afterAd, adBreakDone })` runs a break.
 *
 * Placements follow Y8's Ad Placement Guidelines: for single-player games an
 * interstitial must be triggered by the player clicking a button (Play, Next,
 * Retry, Continue); automatic ads when a run ends are not allowed. Therefore:
 *   - runStart: before every campaign expedition, triggered by the Depart /
 *     Retry / Fresh button click. The first expedition of the session uses
 *     type "start"; later ones use type "next".
 *   - runResult: disabled (the result screen opens automatically, not by click).
 *   - abandon / restart: no ad.
 * Training, replays, `?mode=lab` and `?mode=2d` never call this adapter.
 *
 * `autoLogin: false`: the game uses no Y8 account features, so the page never
 * reloads for authentication. Rewarded ads and leaderboards are not enabled.
 */
import type { PlatformAdapter, PlatformHost, RunEndReason } from "../../types";

const SDK_URL = "https://cdn.y8.com/minimal-sdk/2-0/y8.min.js";
const SDK_SCRIPT_ID = "y8-sdk";
/** Resolve init after the SDK is ready; blocked/slow scripts boot without ads. */
const INIT_TIMEOUT_MS = 4000;
/** If the break has not started by now, let the run proceed (late ads still pause). */
const AD_START_GRACE_MS = 1500;
/** Last-resort release if a started break never reports its end. */
const AD_MAX_WAIT_MS = 60_000;

/**
 * Placement policy in one place; edit here to change ad breaks.
 * `runResult` stays off: Y8 forbids automatic interstitials on a single-player
 * result screen; the next click on Retry/Play goes through `runStart` instead.
 */
const PLACEMENTS = {
  runStart: true,
  runResult: false,
  abandon: false,
  restart: false,
} as const;

type Y8AdType = "start" | "pause" | "next" | "browse" | "reward";
interface Y8AdBreakInfo {
  breakType?: string;
  breakName?: string;
  breakFormat?: string;
  breakStatus?: string;
}
interface Y8ShowAdOptions {
  type: Y8AdType;
  name?: string;
  beforeAd?: () => void;
  afterAd?: () => void;
  beforeReward?: (showAdFn: () => void) => void;
  adDismissed?: () => void;
  adViewed?: () => void;
  adBreakDone?: (info: Y8AdBreakInfo) => void;
}
interface Y8AdConfig {
  gameId?: string;
  preloadAdBreaks?: "on" | "auto";
  sound?: "on" | "off";
  onReady?: () => void;
}
interface Y8Sdk {
  init?: (app: { appId: string; autoLogin: boolean }, ads?: Y8AdConfig) => void;
  showAd?: (options: Y8ShowAdOptions) => Promise<void> | void;
}
interface Y8Window extends Window {
  y8?: { sdk?: () => Y8Sdk; emitReadyEvent?: () => void };
}

let host: PlatformHost | undefined;
let sdk: Y8Sdk | undefined;
let initResolve: (() => void) | undefined;
let initialized = false;
let startedRuns = 0;

/**
 * Run one ad break and resolve when the game may continue.
 * `beforeAd` pauses/mutes via `host.setAdPaused(true)`; `afterAd` releases it.
 * A break that never starts (no fill / frequency cap / blocked) resolves after
 * the grace window; a late break still pauses through beforeAd/afterAd.
 */
function requestAd(type: Y8AdType, name: string): Promise<void> {
  const current = sdk;
  if (typeof current?.showAd !== "function") return Promise.resolve();
  const showAd = current.showAd.bind(current);
  return new Promise<void>((resolve) => {
    let started = false;
    let settled = false;
    let grace = 0;
    let hard = 0;
    const finish = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(grace);
      window.clearTimeout(hard);
      resolve();
    };
    grace = window.setTimeout(() => {
      if (!started) finish();
    }, AD_START_GRACE_MS);
    hard = window.setTimeout(() => {
      if (started) host?.setAdPaused(false);
      finish();
    }, AD_MAX_WAIT_MS);
    const options: Y8ShowAdOptions = {
      type,
      name,
      beforeAd: () => {
        started = true;
        window.clearTimeout(grace);
        host?.setAdPaused(true);
      },
      afterAd: () => {
        host?.setAdPaused(false);
        finish();
      },
      adBreakDone: (info) => {
        if (info?.breakStatus && info.breakStatus !== "viewed") {
          console.debug("[y8] ad break", info.breakStatus, info.breakName ?? name);
        }
        finish();
      },
    };
    try {
      const result = showAd(options);
      if (result && typeof result.catch === "function") result.catch(() => finish());
    } catch (error) {
      console.warn("[y8] showAd failed", error);
      if (started) host?.setAdPaused(false);
      finish();
    }
  });
}

const adapter: PlatformAdapter = {
  id: "y8",
  init(hostArg) {
    host = hostArg;
    if (initialized) return Promise.resolve();
    return new Promise<void>((resolve) => {
      let done = false;
      let timer = 0;
      let started = false;
      const finish = () => {
        if (done) return;
        done = true;
        window.clearTimeout(timer);
        if (initResolve === finish) initResolve = undefined;
        resolve();
      };
      initResolve = finish;
      const start = () => {
        if (started) return;
        started = true;
        const y8 = (window as Y8Window).y8;
        const instance = y8?.sdk?.();
        if (typeof instance?.init !== "function") {
          finish();
          return;
        }
        sdk = instance;
        initialized = true;
        try {
          instance.init(
            { appId: __PORTAL__.appId ?? "", autoLogin: false },
            { gameId: __PORTAL__.gameId, preloadAdBreaks: "auto" },
          );
        } catch (error) {
          console.warn("[y8] init failed", error);
        }
        finish();
      };
      window.addEventListener("y8sdk.ready", start, { once: true });
      if (!document.getElementById(SDK_SCRIPT_ID)) {
        const script = document.createElement("script");
        script.id = SDK_SCRIPT_ID;
        script.src = SDK_URL;
        script.async = true;
        script.onerror = finish;
        document.head.appendChild(script);
      }
      // The SDK may already be loaded before this listener exists; the docs
      // provide emitReadyEvent for that case. The timeout also covers it.
      window.setTimeout(() => {
        const y8 = (window as Y8Window).y8;
        if (!started && typeof y8?.emitReadyEvent === "function") y8.emitReadyEvent();
      }, 0);
      timer = window.setTimeout(finish, INIT_TIMEOUT_MS);
    });
  },
  ready() {
    // Y8 has no separate loading-finished call; the SDK is initialized in init().
  },
  async runStart() {
    if (!PLACEMENTS.runStart) return;
    const first = startedRuns === 0;
    startedRuns++;
    await requestAd(first ? "start" : "next", first ? "run-start" : "run-next");
  },
  runEnd({ reason }: { reason: RunEndReason }) {
    const show =
      reason === "result"
        ? PLACEMENTS.runResult
        : reason === "abandon"
          ? PLACEMENTS.abandon
          : PLACEMENTS.restart;
    if (show) void requestAd("next", "run-" + reason);
  },
};

export default adapter;
