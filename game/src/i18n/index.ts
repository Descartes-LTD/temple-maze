/**
 * Shared i18next instance for English (source) and bundled Simplified Chinese.
 * Initialisation is synchronous after the first await; keys are flat dotted
 * names and interpolation uses single braces rather than i18next's default.
 */
import i18next from "i18next";
import en from "./locales/en.json";
import zhCN from "./locales/zh-CN.json";

export type SupportedLanguage = "en" | "zh-CN";
export const SUPPORTED_LANGUAGES: readonly SupportedLanguage[] = ["en", "zh-CN"];
export const DEFAULT_LANGUAGE: SupportedLanguage = "en";

let readyPromise: Promise<void> | null = null;

export async function initI18n(language: SupportedLanguage = DEFAULT_LANGUAGE): Promise<void> {
  if (!readyPromise) {
    readyPromise = i18next
      .init({
        resources: {
          en: { translation: en },
          "zh-CN": { translation: zhCN },
        },
        lng: language,
        fallbackLng: DEFAULT_LANGUAGE,
        supportedLngs: [...SUPPORTED_LANGUAGES],
        initAsync: false,
        interpolation: { escapeValue: false, prefix: "{", suffix: "}" },
      })
      .then(() => undefined);
  }
  await readyPromise;
  if (i18next.language !== language) {
    await i18next.changeLanguage(language);
  }
}

export async function setLanguage(language: SupportedLanguage): Promise<void> {
  await initI18n(language);
  await i18next.changeLanguage(language);
  if (typeof document !== "undefined") {
    document.documentElement.lang = language;
  }
}

export function getLanguage(): SupportedLanguage {
  return i18next.language === "zh-CN" ? "zh-CN" : "en";
}

export function t(key: string, options?: Record<string, unknown>): string {
  return String(i18next.t(key, options as never));
}

export function defaultValueOrKey(key: string, fallback: string): string {
  const translated = i18next.t(key);
  return translated === key ? fallback : translated;
}
