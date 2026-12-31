import { describe, expect, it } from "vitest";
import en from "../src/i18n/locales/en.json";
import zhCN from "../src/i18n/locales/zh-CN.json";
import { DEFAULT_LANGUAGE, getLanguage, initI18n, setLanguage, t } from "../src/i18n";

function flattenKeys(value: unknown, prefix = ""): string[] {
  if (!value || typeof value !== "object") return [prefix];
  const keys: string[] = [];
  for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
    const nextPrefix = prefix ? `${prefix}.${key}` : key;
    if (child && typeof child === "object") keys.push(...flattenKeys(child, nextPrefix));
    else keys.push(nextPrefix);
  }
  return keys;
}

describe("i18n base", () => {
  it("keeps en and zh-CN key sets identical", () => {
    const enKeys = flattenKeys(en).sort();
    const zhKeys = flattenKeys(zhCN).sort();
    expect(zhKeys).toEqual(enKeys);
  });

  it("defaults to English and switches to the bundled Chinese locale", async () => {
    await initI18n(DEFAULT_LANGUAGE);
    expect(getLanguage()).toBe("en");
    expect(t("item.petrify.name")).toBe("Petrify");
    expect(t("grade.perfect")).toBe("Perfect");

    await setLanguage("zh-CN");
    expect(getLanguage()).toBe("zh-CN");
    expect(t("item.petrify.name")).toBe("石化");
    expect(t("grade.perfect")).toBe("完美");

    await setLanguage("en");
    expect(t("app.title")).toBe("Relic Vigil · P0.5 Rule Debug");
  });

  it("interpolates values without relying on string concatenation", async () => {
    await setLanguage("en");
    expect(t("debug.seedValue", { seed: 42 })).toBe("Seed 42");
    await setLanguage("zh-CN");
    expect(t("debug.seedValue", { seed: 42 })).toBe("种子 42");
  });
});
