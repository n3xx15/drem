import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { zipSync } from "fflate";
import { createSilero, sileroText, unzipEntry } from "../electron/speech/silero.js";

// Stands in for drem_tts.py: same JSON-lines protocol, writes the text into the "WAV" so tests can check it.
const FAKE_HELPER = `
const fs = require("node:fs");
const rl = require("node:readline").createInterface({ input: process.stdin });
rl.on("line", (line) => {
  const req = JSON.parse(line);
  if (req.text === "fail") return console.log(JSON.stringify({ id: req.id, error: "boom" }));
  fs.writeFileSync(req.out, "RIFF" + JSON.stringify([req.lang, req.speaker, req.text]));
  console.log(JSON.stringify({ id: req.id, ok: true }));
});`;

function fixture() {
  const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), "drem-silero-"));
  fs.writeFileSync(path.join(baseDir, "manifest.json"), JSON.stringify({
    engine: "silero", installedAt: "2026-12-08T00:00:00Z", bytes: 123,
    languages: { ru: { speakers: ["xenia", "aidar"], defaultSpeaker: "xenia" } },
  }));
  return createSilero({ baseDir, script: FAKE_HELPER, pythonPath: process.execPath });
}

test("sileroText converts stress marks and drops cloze braces", () => {
  assert.equal(sileroText("Вода́ {{холо́дная}}; да"), "Вод+а хол+одная, да");
  assert.equal(sileroText("  ёлка\n\n "), "ёлка");
});

test("unzipEntry extracts stored and deflated entries", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "drem-zip-"));
  const zip = path.join(dir, "a.whl");
  fs.writeFileSync(zip, zipSync({ "x/uv.exe": [Buffer.from("binary".repeat(50)), { level: 9 }], "y.txt": [Buffer.from("plain"), { level: 0 }] }));
  unzipEntry(zip, "x/uv.exe", path.join(dir, "uv.exe"));
  unzipEntry(zip, "y.txt", path.join(dir, "y.txt"));
  assert.equal(fs.readFileSync(path.join(dir, "uv.exe"), "utf8"), "binary".repeat(50));
  assert.equal(fs.readFileSync(path.join(dir, "y.txt"), "utf8"), "plain");
  assert.throws(() => unzipEntry(zip, "missing", path.join(dir, "m")), /not found/);
});

test("synthesize talks to the helper, caches and validates", async () => {
  const silero = fixture();
  try {
    assert.deepEqual(silero.status(), { state: "ready", languages: { ru: { speakers: ["xenia", "aidar"], defaultSpeaker: "xenia" } }, bytes: 123 });
    const wav = await silero.synthesize({ text: "Приве́т", lang: "ru", speaker: "nobody" });
    assert.deepEqual(JSON.parse(wav.toString("utf8").slice(4)), ["ru", "xenia", "Прив+ет"]);
    assert.equal(fs.readdirSync(path.join(silero.baseDir, "cache")).length, 1);
    await silero.synthesize({ text: "Приве́т", lang: "ru", speaker: "xenia" });
    assert.equal(fs.readdirSync(path.join(silero.baseDir, "cache")).length, 1, "second call is served from the cache");
    await assert.rejects(silero.synthesize({ text: "fail", lang: "ru" }), /boom/);
    await assert.rejects(silero.synthesize({ text: "hi", lang: "de" }), /no neural voice/);
    await assert.rejects(silero.synthesize({ text: "x".repeat(601), lang: "ru" }), /invalid text/);
  } finally {
    await silero.uninstall();
  }
  assert.equal(silero.status().state, "missing");
  assert.equal(fs.existsSync(silero.baseDir), false);
});

test("install refuses to run outside Windows", async () => {
  const silero = createSilero({ baseDir: path.join(os.tmpdir(), "drem-none"), script: "", platform: "linux" });
  await assert.rejects(silero.install());
});
