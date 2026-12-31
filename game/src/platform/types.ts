/**
 * Contract between the game shell and a portal adapter.
 *
 * Baseline language: the game emits semantic lifecycle events and never knows
 * which SDK is present. Each release branch implements the adapter in its own
 * folder, so portal SDK updates stay isolated from shared game updates.
 *
 * Only real campaign expeditions reach this layer. Training lessons, replays,
 * the 2D debugger and `?mode=lab` never call `runStart` / `runEnd`.
 */
export interface RunContext {
  /** True for the first campaign expedition of this page session. */
  firstRunInSession: boolean;
}

export type RunEndReason =
  /** The run reached a result screen (cleared or failed). */
  | "result"
  /** The player abandoned the run (or returned to the hub). */
  | "abandon"
  /** The run was abandoned only to start another expedition immediately. */
  | "restart";

export interface PlatformHost {
  /**
   * Called by the adapter while an advertisement occupies the screen.
   * `true` mutes audio and freezes simulation/input; `false` only releases the
   * ad pause and never resumes a pause the player or a result screen owns.
   */
  setAdPaused(paused: boolean): void;
}

export interface PlatformAdapter {
  readonly id: string;
  /**
   * Load/initialise the portal SDK. Must always resolve: blocked scripts,
   * network failures and timeouts fall back to a no-op so the game still boots.
   */
  init(host: PlatformHost): Promise<void>;
  /** Assets are loaded and the hub (or first screen) is interactive. */
  ready(): void;
  /**
   * Called before a campaign expedition starts. Adapters may show a start
   * interstitial and resolve when the game may proceed (gameplay is paused
   * during the wait). Must never reject and must resolve on a bounded timeout.
   */
  runStart(ctx: RunContext): Promise<void>;
  /**
   * Called once when a campaign expedition ends. The game is already paused
   * on the result/pause screen, so adapters may fire an interstitial here.
   */
  runEnd(ctx: RunContext & { reason: RunEndReason }): void;
}
