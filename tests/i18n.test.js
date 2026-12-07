import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { CATALOGS, t, applyLocale } from "../src/ui/i18n.js";
import { editorFields } from "../src/ui/cardViews.js";
import { cardTypes } from "../src/core/cardTypes/index.js";
import { LAYOUTS } from "../src/core/languages/keyboards.js";

globalThis.document ??= { documentElement: {} };

function flatten(node, prefix = "", out = {}) {
  for (const [k, v] of Object.entries(node)) {
    const key = prefix ? `${prefix}.${k}` : k;
    const isPlural = v && typeof v === "object" && "other" in v;
    if (v && typeof v === "object" && !isPlural) flatten(v, key, out);
    else out[key] = v;
  }
  return out;
}

const placeholders = (v) => [...new Set(JSON.stringify(v).match(/\{\w+\}/g) ?? [])].sort();
const sources = (dir) => readdirSync(dir).flatMap((n) => {
  const p = join(dir, n);
  return statSync(p).isDirectory() ? sources(p) : p.endsWith(".js") ? [p] : [];
});

const flat = Object.fromEntries(Object.entries(CATALOGS).map(([code, c]) => [code, flatten(c)]));
const reference = flat.en;

test("all catalogs have the same keys and placeholders", () => {
  for (const [code, catalog] of Object.entries(flat)) {
    assert.deepEqual(Object.keys(catalog).sort(), Object.keys(reference).sort(), `keys of "${code}" differ from "en"`);
    for (const [key, value] of Object.entries(catalog)) {
      assert.deepEqual(placeholders(value), placeholders(reference[key]), `placeholders of ${code}:${key}`);
    }
  }
});

test("every literal key used in the source exists", () => {
  const used = new Set();
  for (const file of sources("src")) {
    for (const m of readFileSync(file, "utf8").matchAll(/\bt\(\s*"([a-zA-Z][\w.]*\.[\w.]+)"/g)) used.add(m[1]);
    for (const m of readFileSync(file, "utf8").matchAll(/\bt\([^()]*\?\s*"([\w.]+)"\s*:\s*"([\w.]+)"/g)) { used.add(m[1]); used.add(m[2]); }
  }
  const missing = [...used].filter((k) => !(k in reference));
  assert.deepEqual(missing, []);
});

test("dynamic keys exist: card types, editor fields, keyboard variants, error codes", () => {
  for (const { type } of cardTypes()) {
    assert.ok(`cardType.${type}` in reference, `cardType.${type}`);
    for (const f of editorFields(type)) {
      assert.ok(`editor.${type}.${f.key}` in reference, `editor.${type}.${f.key}`);
      if (f.hint) assert.ok(`editor.${type}.${f.key}Hint` in reference, `editor.${type}.${f.key}Hint`);
    }
  }
  for (const layout of Object.values(LAYOUTS)) {
    if (layout.variant.startsWith("@")) assert.ok(`keyboard.variant.${layout.variant.slice(1)}` in reference, layout.variant);
  }
  const codes = new Set();
  for (const file of [...sources("src"), ...sources("electron")]) {
    const text = readFileSync(file, "utf8");
    for (const m of text.matchAll(/(?:cardError|new AppError|new CardError)\(\s*"(\w+)"/g)) codes.add(m[1]);
    for (const m of text.matchAll(/\{ code: "(\w+)", params/g)) codes.add(m[1]);
  }
  const missing = [...codes].filter((c) => !(`error.${c}` in reference));
  assert.deepEqual(missing, []);
});

test("plural forms and placeholders resolve per locale", () => {
  applyLocale("de");
  assert.equal(t("count.cards", { count: 1 }), "1 Karte");
  assert.equal(t("count.cards", { count: 5 }), "5 Karten");
  applyLocale("en");
  assert.equal(t("count.cards", { count: 1 }), "1 card");
  assert.equal(t("spelling.wrongChar", { typed: "ж", expected: "в", n: 1 }), "Wrong: “ж” instead of “в” (character 1) – please correct it.");
  assert.equal(t("does.not.exist"), "does.not.exist");
});
