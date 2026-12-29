/**
 * Shared inline SVG glyphs (gameplay HUD, item slots, minimap and codex).
 * Keeping these as vector paths means icon meaning does not depend on a
 * baked bitmap or on colour alone.
 */
import { t, getLanguage } from "../i18n";
import type { Difficulty } from "../core/types";

export const guardMask = "M2 1L8 6H16L22 1V17L12 23L2 17Z";
export const guardEyes = "M5 10L10 12V15L5 13ZM19 10L14 12V15L19 13Z";

const paths: Record<string, string> = {
  guard: `<path fill="currentColor" stroke="none" d="${guardMask}"/><path fill="#061316" stroke="none" d="${guardEyes}"/>`,
  coin: '<circle cx="12" cy="12" r="9"/><path d="m12 6 5 6-5 6-5-6z"/>',
  gem: '<path d="M2 9 7 4h10l5 5-10 12zM2 9h20M8 9l4 12 4-12-4-5z"/>',
  doll: '<circle cx="12" cy="6" r="3.2"/><path d="M5 10l7 2 7-2M12 12v4m-4 5 4-5 4 5"/>',
  hammer: '<path d="M11 11 3 19l2 2 8-8m-5-6 5-5 9 9-5 5zM11 4l9 9"/>',
  pause: '<path stroke-width="4" d="M8 5v14m8-14v14"/>',
  move: '<path d="m5 15 7-7 7 7"/>',
  speed:
    '<path fill="currentColor" stroke="none" d="M13 1h8l-7 9h8L7 24l4-11H5z"/><path d="M4 5h4M2 9h3m-3 8h4"/>',
  phase:
    '<path fill="currentColor" stroke="none" fill-rule="evenodd" d="M3 22V10a9 9 0 0 1 18 0v12l-5-3-4 3-4-3zM7 9v5h3V9zm7 0v5h3V9z"/>',
  petrify:
    '<path fill="currentColor" stroke="none" d="m2 8 8-6 8 2-6 6zM2 10l9 2 2 10-11-4zm11 2 6-6 4 11-8 5z"/>',
  trap: '<path fill="currentColor" stroke="none" d="m1 4 6 7 2-6 3 7 3-7 2 6 6-7-4 13H5z"/><path stroke-width="3" d="M5 21h14"/>',
  lightFoot:
    '<g fill="currentColor" stroke="none"><g transform="rotate(-15 7 13)"><path d="M4 15C4 13 2 12 2 9c0-7 9-7 9 0 0 3-2 4-2 6zM4 17h5v2a2.5 2.5 0 1 1-5 0z"/></g><g transform="rotate(15 17 10)"><path d="M15 12c0-2-2-3-2-6 0-7 9-7 9 0 0 3-2 4-2 6zM15 14h5v2a2.5 2.5 0 1 1-5 0z"/></g></g>',
  smoke:
    '<path d="m12 9 3-5q2-2 4 1M19 2l1-1m1 5h2m-4 2 1 2"/><circle cx="10" cy="15" r="8" fill="currentColor" stroke="none"/><path stroke="#24304a" d="M5 15q0-3 3-4"/><path stroke-width="3" d="m11 6 5 3"/>',
  key: '<circle cx="8" cy="8" r="5"/><path d="m12 12 9 9m-6-6 3-3m0 6 3-3"/>',
  relic: '<path d="m12 2 9 9-9 11L3 11zM9 11l3 4 3-4-3-3z"/>',
};
export const icon = (name: string) =>
  `<svg data-icon="${name}" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round">${paths[name]}</svg>`;

export function markup(difficulty: Difficulty, campaign: boolean) {
  return `<main id="temple" class="${difficulty}">
    <canvas id="world"></canvas><div class="vignette"></div><canvas id="markers"></canvas>
    <section class="stats glass">
      <div class="score"><small>${t("debug.score")}</small><strong id="score"></strong></div>
      <span class="count">${icon("coin")}<b id="coins"></b></span>
      <span class="count jade">${icon("gem")}<b id="gems"></b></span>
      <div id="relic-slot" class="relic-slot" role="img" aria-live="polite"></div>
      <div class="life" aria-label="${t("debug.dolls")}">${icon("doll")}${icon("doll")}</div>
    </section>
    <header><h1 id="place">${t("scene.title")}</h1><span id="objective"></span></header>
    <button class="glass" id="pause" aria-label="${t("debug.paused")}">${icon("pause")}</button>
    <button id="atlas" aria-expanded="false" aria-keyshortcuts="Tab M" aria-label="${t("scene.map")}" title="${t("scene.map")} (Tab / M)">
      <canvas id="map"></canvas><i>N</i>
      <span class="legend">${t("scene.remaining")}
        <span class="map-coins">${t("debug.coins")} <b id="coins-left"></b></span>
        <span class="map-gems">${t("debug.gems")} <b id="gems-left"></b></span>
        <span class="map-guards">${icon("guard")}${t("debug.guardians")}</span>
      </span>
    </button>
    <div id="effects"></div><div id="toast" role="status"></div>
    <nav id="pad">${(["up", "left", "down", "right"] as const).map((d, i) => `<button data-dir="${d}" aria-label="${t("scene." + d)}">${icon("move")}<kbd>${"WASD"[i]}</kbd></button>`).join("")}</nav>
    <footer><span id="mode"></span><span id="clock"></span><span id="seed"></span></footer>
    <section class="gear"><div id="slots"></div><button id="mallet" aria-label="${t("debug.hammer")}">${icon("hammer")}<kbd>E</kbd><span></span></button></section>
    <div id="countdown" hidden>
      <svg viewBox="0 0 100 100" aria-hidden="true">
        <circle cx="50" cy="50" r="44" opacity=".28"/>
        <circle id="ready-arc" cx="50" cy="50" r="44" pathLength="1" stroke-dasharray="1" transform="rotate(-90 50 50)"/>
        <path fill="currentColor" stroke="none" d="M50 0l4 6-4 6-4-6zM50 88l4 6-4 6-4-6zM0 50l6-4 6 4-6 4zM88 50l6-4 6 4-6 4z"/>
      </svg>
      <strong id="ready-digit" role="status" aria-atomic="true"></strong>
    </div>
    <section id="menu" hidden><div class="pane glass">
      <small>${t("scene.title")}</small><h2 id="heading"></h2><p id="summary"></p>
      <div id="breakdown"></div><p id="warning"></p>
      <button id="resume">${t("scene.resume")}</button>
      <button id="sound" hidden></button>
      <button id="retry">${t(campaign ? "hub.retry" : "debug.retrySameSeed")}</button>
      ${
        campaign
          ? `<button id="fresh">${t("hub.new")}</button><button id="return">${t("hub.back")}</button>`
          : `
      <div class="pair"><select id="level" aria-label="${t("debug.difficulty")}">${["normal", "hard", "challenge"].map((d) => `<option value="${d}" ${difficulty === d ? "selected" : ""}>${t("difficulty." + d)}</option>`).join("")}</select>
      <button id="new">${t("debug.newRun")}</button></div>
      <div class="pair"><button id="watch-clear">${t("debug.replayClear")}</button><button id="watch-fail">${t("debug.replayFail")}</button></div>
      <p>${t("hub.practice")}</p><a href="?">${t("hub.back")}</a>`
      }
      <div class="pair"><button id="language">${getLanguage() === "en" ? "简体中文" : "English"}</button><a href="?mode=2d">${t("scene.debug")}</a></div>
      <p>${t("scene.controls")} ${t("hub.drop")}</p><output id="metrics"></output>
    </div></section>
  </main>
  <section id="graphics-lost" hidden role="alert"><div class="pane glass"><p>${t("scene.lost")}</p><button id="reload">${t("scene.reload")}</button></div></section>`;
}
