// Real end-to-end check of the neural voice installer (Windows only, downloads about 1 GB).
// Used by the "Speech" workflow; run locally with: node scripts/silero-check.mjs
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createSilero } from "../electron/speech/silero.js";

const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), "drem-speech-"));
const script = fs.readFileSync(new URL("../electron/speech/drem_tts.py", import.meta.url), "utf8");
const silero = createSilero({ baseDir, script });
let last = "";
const started = Date.now();
const report = () => {
  const site = path.join(baseDir, "venv", "Lib", "site-packages");
  if (!fs.existsSync(site)) return;
  const size = (p) => { let n = 0; const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const f = path.join(d, e.name); e.isDirectory() ? walk(f) : (n += fs.statSync(f).size); } }; fs.statSync(p).isDirectory() ? walk(p) : (n = fs.statSync(p).size); return n; };
  const rows = fs.readdirSync(site).map((e) => [e, size(path.join(site, e))]).sort((a, b) => b[1] - a[1]).slice(0, 8);
  for (const [e, n] of rows) console.log(`  ${(n / 1024 ** 2).toFixed(0).padStart(5)} MB  ${e}`);
  const lib = path.join(site, "torch", "lib");
  for (const f of fs.readdirSync(lib).map((f) => [f, fs.statSync(path.join(lib, f)).size]).sort((a, b) => b[1] - a[1]).slice(0, 8)) console.log(`  ${(f[1] / 1024 ** 2).toFixed(0).padStart(5)} MB  torch/lib/${f[0]}`);
};
const manifest = await silero.install((p) => {
  const line = `${p.stage}${p.language ? ` ${p.language}` : ""}`;
  if (line !== last) console.log(`[${Math.round((Date.now() - started) / 1000)}s] ${line}`);
  last = line;
});
console.log(JSON.stringify({ ...manifest, languages: Object.fromEntries(Object.entries(manifest.languages).map(([l, v]) => [l, `${v.speakers.length} speakers, default ${v.defaultSpeaker}`])) }, null, 2));
report();
for (const f of fs.readdirSync(path.join(baseDir, "models"))) console.log(`  ${(fs.statSync(path.join(baseDir, "models", f)).size / 1024 ** 2).toFixed(0).padStart(5)} MB  models/${f}`);
for (const d of ["python", "venv", "models"]) { let n = 0; const walk = (x) => { for (const e of fs.readdirSync(x, { withFileTypes: true })) { const p = path.join(x, e.name); e.isDirectory() ? walk(p) : (n += fs.statSync(p).size); } }; walk(path.join(baseDir, d)); console.log(`  ${(n / 1024 ** 2).toFixed(0).padStart(5)} MB  ${d}/`); }
if (manifest.skipped) console.warn("::warning::Optional languages skipped:", manifest.skipped);

const samples = { ru: "Я́блоко {{па́дает}} недалеко́ от я́блони.", uk: "Добрий день! Як справи?" };
for (const lang of Object.keys(manifest.languages)) {
  const wav = await silero.synthesize({ text: samples[lang], lang });
  if (wav.toString("ascii", 0, 4) !== "RIFF" || wav.length < 20000) throw new Error(`${lang}: no usable audio (${wav.length} bytes)`);
  const out = path.join(process.env.SPEECH_OUT ?? baseDir, `sample-${lang}.wav`);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, wav);
  console.log(`${lang}: ${wav.length} bytes -> ${out}`);
}
const t0 = Date.now();
await silero.synthesize({ text: "Это второй тест скорости.", lang: "ru" });
console.log(`warm synthesis: ${Date.now() - t0} ms`);
await silero.uninstall();
console.log(`uv + models downloaded: ${(manifest.downloaded / 1024 ** 2).toFixed(0)} MB (plus Python and packages via uv), installed: ${(manifest.bytes / 1024 ** 2).toFixed(0)} MB, total ${Math.round((Date.now() - started) / 1000)} s`);
