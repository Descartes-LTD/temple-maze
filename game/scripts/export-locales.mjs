import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";

function catalog(locale) {
  const entries = new Map();
  function visit(value, key) {
    if (typeof value === "string") {
      assert(value.trim(), "Empty text at " + key);
      entries.set(key, value);
      return;
    }
    for (const [id, child] of Object.entries(value)) visit(child, key ? key + "." + id : id);
  }
  visit(JSON.parse(readFileSync(`src/i18n/locales/${locale}.json`, "utf8")), "");
  return entries;
}

const en = catalog("en"),
  zh = catalog("zh-CN");
assert.deepEqual([...en.keys()].sort(), [...zh.keys()].sort());
const placeholders = (value) => (value.match(/\{[^{}]+\}/g) ?? []).sort().join(" ");
const rows = [["key", "en", "zh-CN", "placeholders", "translation"]];
for (const [key, source] of en) {
  const target = zh.get(key);
  assert.equal(placeholders(source), placeholders(target), "Placeholder mismatch at " + key);
  rows.push([key, source, target, placeholders(source), ""]);
}
const quote = (value) => '"' + value.replaceAll('"', '""') + '"';
const csv = "\ufeff" + rows.map((row) => row.map(quote).join(",")).join("\n") + "\n";
const file = "../docs/whitebox/translations.csv";
if (process.argv.includes("--check")) {
  assert(readFileSync(file, "utf8").replaceAll("\r\n", "\n") === csv, "Run pnpm i18n:export");
} else {
  mkdirSync("../docs/whitebox", { recursive: true });
  writeFileSync(file, csv);
}
console.log(en.size, "localized strings");
