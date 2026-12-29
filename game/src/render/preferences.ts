/**
 * Local-only presentation preferences (volume, reduced motion, guard symbols).
 * Stored under a separate key from the campaign save and always best-effort:
 * private browsing or full storage must never block play.
 */
import { t } from "../i18n";

const key = "temple-maze.preferences";
export const guardSymbols = { red: "▲", pink: "◆", blue: "●", orange: "■" } as const;
export class Preferences {
  motion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  symbols = false;
  volume = 80;
  constructor() {
    try {
      const data = JSON.parse(localStorage.getItem(key) ?? "{}");
      if (typeof data.motion === "boolean") this.motion = data.motion;
      if (typeof data.symbols === "boolean") this.symbols = data.symbols;
      if (Number.isInteger(data.volume) && data.volume >= 0 && data.volume <= 100) this.volume = data.volume;
    } catch {
      /* Use defaults when storage is unavailable. */
    }
    this.apply();
  }
  private apply() {
    document.documentElement.classList.toggle("still", this.motion);
    document.documentElement.classList.toggle("symbols", this.symbols);
  }
  markup() {
    return `<div class="preferences">
      <label>${t("scene.volume")} <input type="range" min="0" max="100" value="${this.volume}" data-option="volume"><output>${this.volume}%</output></label>
      <label><input type="checkbox" data-option="motion" ${this.motion ? "checked" : ""}>${t("scene.motion")}</label>
      <label><input type="checkbox" data-option="symbols" ${this.symbols ? "checked" : ""}>${t("scene.symbols")}</label>
      <p>${t("scene.symbolHint")}</p>
    </div>`;
  }
  update(input: HTMLInputElement) {
    const option = input.dataset.option;
    if (option === "volume") {
      this.volume = input.valueAsNumber;
      input.parentElement!.querySelector("output")!.textContent = this.volume + "%";
    } else if (option === "motion" || option === "symbols") this[option] = input.checked;
    else return;
    this.apply();
    try {
      localStorage.setItem(key, JSON.stringify(this));
    } catch {
      /* Session only. */
    }
  }
}
