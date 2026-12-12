// Neural voices with Silero TTS, installed on request into a private folder and run as a local
// helper process (stdin/stdout, no port). Plain Node so it can be tested and run in CI without Electron.
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import https from "node:https";
import path from "node:path";
import readline from "node:readline";
import zlib from "node:zlib";

// Pinned installer for the Python runtime (uv verifies the Python download itself).
export const UV = {
  version: "0.13.13",
  url: "https://files.pythonhosted.org/packages/59/e9/646732e4df8bf1bae092fc6ec6ba7342e761765e21be7abc9407d55d7212/uv-0.13.13-py3-none-win_amd64.whl",
  sha256: "1ea07f3b99c765389a9373b132d221da89fe592571a10c561a7f0571c5a2292f",
  entry: "uv-0.13.13.data/scripts/uv.exe",
};
export const PYTHON_VERSION = "3.12";
export const PACKAGES = ["torch==2.15.*", "numpy", "scipy"]; // scipy: required by the v5 model package
export const MODELS = {
  ru: { file: "v5_ru.pt", url: "https://models.silero.ai/models/tts/ru/v5_ru.pt", required: true, defaultSpeaker: "xenia" },
  uk: { file: "v5_cis_base_nostress.pt", url: "https://models.silero.ai/models/tts/ru/v5_cis_base_nostress.pt", required: false },
};
export const LANGUAGES = Object.keys(MODELS);
/** Hosts DREM itself downloads from; uv additionally contacts github.com (Python), download.pytorch.org and pypi.org. */
const DOWNLOAD_HOSTS = new Set(["files.pythonhosted.org", "models.silero.ai"]);
const MAX_TEXT = 600;
const CACHE_LIMIT = 300 * 1024 * 1024;
const REQUEST_TIMEOUT = 120_000;
const TEST_SENTENCE = "Приве́т! Это проверка голоса.";

/** "вода́" → "вод+а": Silero reads "+" before the stressed vowel; card stress marks win over guessing. */
export function sileroText(text) {
  return String(text ?? "")
    .replace(/\{\{([^{}]+)\}\}/g, "$1")
    .normalize("NFC")
    .replace(/(\p{L})[́̀]/gu, "+$1")
    .replace(/\s*;\s*/g, ", ")
    .replace(/\s+/g, " ")
    .trim();
}

export function download(url, dest, { sha256, onProgress = () => {}, redirects = 5 } = {}) {
  return new Promise((resolve, reject) => {
    const host = new URL(url).hostname;
    if (!DOWNLOAD_HOSTS.has(host) && !host.endsWith(".silero.ai")) return reject(new Error(`download host not allowed: ${host}`));
    https.get(url, { headers: { "User-Agent": "DREM" } }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.resume();
        if (!redirects) return reject(new Error("too many redirects"));
        return resolve(download(new URL(res.headers.location, url).href, dest, { sha256, onProgress, redirects: redirects - 1 }));
      }
      if (res.statusCode !== 200) { res.resume(); return reject(new Error(`download failed (${res.statusCode}): ${url}`)); }
      const total = Number(res.headers["content-length"]) || 0;
      const hash = createHash("sha256");
      const part = `${dest}.part`;
      const out = fs.createWriteStream(part);
      let done = 0;
      res.on("data", (chunk) => { hash.update(chunk); done += chunk.length; onProgress(total ? done / total : 0, done); });
      res.pipe(out);
      out.on("finish", () => {
        const digest = hash.digest("hex");
        if (sha256 && digest !== sha256) { fs.rmSync(part, { force: true }); return reject(new Error(`checksum mismatch for ${path.basename(dest)}`)); }
        fs.renameSync(part, dest);
        resolve({ bytes: done, sha256: digest });
      });
      out.on("error", reject);
      res.on("error", reject);
    }).on("error", reject);
  });
}

/** Extracts one entry from a ZIP file (stored or deflated); enough for the uv wheel. */
export function unzipEntry(zipFile, entryName, dest) {
  const buf = fs.readFileSync(zipFile);
  let eocd = buf.length - 22;
  while (eocd >= 0 && buf.readUInt32LE(eocd) !== 0x06054b50) eocd--;
  if (eocd < 0) throw new Error("not a zip file");
  let p = buf.readUInt32LE(eocd + 16);
  const count = buf.readUInt16LE(eocd + 10);
  for (let i = 0; i < count; i++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error("bad zip directory");
    const method = buf.readUInt16LE(p + 10);
    const size = buf.readUInt32LE(p + 20);
    const nameLen = buf.readUInt16LE(p + 28), extraLen = buf.readUInt16LE(p + 30), commentLen = buf.readUInt16LE(p + 32);
    const local = buf.readUInt32LE(p + 42);
    const name = buf.toString("utf8", p + 46, p + 46 + nameLen);
    if (name === entryName) {
      const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
      const data = buf.subarray(start, start + size);
      fs.writeFileSync(dest, method === 8 ? zlib.inflateRawSync(data) : data);
      return;
    }
    p += 46 + nameLen + extraLen + commentLen;
  }
  throw new Error(`${entryName} not found in ${path.basename(zipFile)}`);
}

function run(cmd, args, { env, cwd, onLine = () => {} }) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { env, cwd, windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
    const tail = [];
    const collect = (stream) => readline.createInterface({ input: stream }).on("line", (l) => { onLine(l); tail.push(l); if (tail.length > 30) tail.shift(); });
    collect(child.stdout);
    collect(child.stderr);
    child.on("error", reject);
    child.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`${path.basename(cmd)} ${args[0]} failed (${code}):\n${tail.join("\n")}`))));
  });
}

/** Removes files only needed to compile against PyTorch (headers, import libraries, CMake files). */
function pruneBuildFiles(venv) {
  const site = path.join(venv, "Lib", "site-packages");
  if (!fs.existsSync(site)) return;
  for (const dir of ["torch/include", "torch/share", "torch/lib/cmake"]) fs.rmSync(path.join(site, dir), { recursive: true, force: true });
  const lib = path.join(site, "torch", "lib");
  if (fs.existsSync(lib)) for (const f of fs.readdirSync(lib)) if (f.endsWith(".lib")) fs.rmSync(path.join(lib, f), { force: true });
}

function dirSize(dir) {
  let total = 0;
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.isFile()) total += fs.statSync(p).size;
    }
  };
  if (fs.existsSync(dir)) walk(dir);
  return total;
}

/**
 * baseDir: private folder (e.g. %LOCALAPPDATA%\DREM\speech). script: source of drem_tts.py.
 * pythonPath: optional override (tests use a fake helper).
 */
export function createSilero({ baseDir, script, platform = process.platform, pythonPath, env = process.env }) {
  const manifestFile = path.join(baseDir, "manifest.json");
  const cacheDir = path.join(baseDir, "cache");
  const python = pythonPath ?? path.join(baseDir, "venv", platform === "win32" ? "Scripts/python.exe" : "bin/python");
  let installing = null;
  let helper = null;

  const readManifest = () => { try { return JSON.parse(fs.readFileSync(manifestFile, "utf8")); } catch { return null; } };

  function childEnv(extra = {}) {
    const keep = ["SystemRoot", "SYSTEMROOT", "TEMP", "TMP", "PATH", "Path", "HOME", "USERPROFILE", "LOCALAPPDATA", "APPDATA", "HTTPS_PROXY", "HTTP_PROXY", "NO_PROXY", "SSL_CERT_FILE"];
    const out = Object.fromEntries(keep.filter((k) => env[k] !== undefined).map((k) => [k, env[k]]));
    return { ...out, PYTHONUTF8: "1", PYTHONIOENCODING: "utf-8", PYTHONDONTWRITEBYTECODE: "1", ...extra };
  }

  // ------------------------------------------------------------ helper process

  function startHelper() {
    fs.writeFileSync(path.join(baseDir, "drem_tts.py"), script);
    const child = spawn(python, [path.join(baseDir, "drem_tts.py")], { cwd: baseDir, env: childEnv(), windowsHide: true, stdio: ["pipe", "pipe", "pipe"] });
    const pending = new Map();
    let nextId = 0;
    const stderr = [];
    const fail = (err) => { for (const p of pending.values()) { clearTimeout(p.timer); p.reject(err); } pending.clear(); if (helper?.child === child) helper = null; };
    readline.createInterface({ input: child.stdout }).on("line", (line) => {
      let msg;
      try { msg = JSON.parse(line); } catch { return; }
      const p = pending.get(msg.id);
      if (!p) return;
      pending.delete(msg.id);
      clearTimeout(p.timer);
      msg.error ? p.reject(new Error(msg.error)) : p.resolve(msg);
    });
    readline.createInterface({ input: child.stderr }).on("line", (l) => { stderr.push(l); if (stderr.length > 20) stderr.shift(); });
    child.on("error", fail);
    child.on("exit", (code) => fail(new Error(`speech helper stopped (${code}): ${stderr.slice(-5).join(" | ")}`)));
    const request = (body) => new Promise((resolve, reject) => {
      const id = ++nextId;
      const timer = setTimeout(() => { pending.delete(id); reject(new Error("speech helper timed out")); }, REQUEST_TIMEOUT);
      pending.set(id, { resolve, reject, timer });
      child.stdin.write(`${JSON.stringify({ ...body, id })}\n`);
    });
    helper = { child, request };
    return helper;
  }

  const ask = (body) => (helper ?? startHelper()).request(body);

  /** Resolves once the helper has exited, so its files are no longer locked (Windows). */
  function stop() {
    const child = helper?.child;
    helper = null;
    if (!child || child.exitCode !== null) return Promise.resolve();
    const exited = new Promise((resolve) => child.once("exit", resolve));
    child.kill();
    return Promise.race([exited, new Promise((r) => setTimeout(r, 5000))]);
  }

  // ------------------------------------------------------------ install

  async function install(onProgress = () => {}) {
    if (installing) return installing;
    installing = (async () => {
      if (platform !== "win32" && !pythonPath) throw new Error("Neural voices are only available on Windows.");
      await stop();
      fs.mkdirSync(path.join(baseDir, "models"), { recursive: true });
      fs.rmSync(manifestFile, { force: true });
      const uvEnv = childEnv({
        UV_CACHE_DIR: path.join(baseDir, "uv-cache"), UV_PYTHON_INSTALL_DIR: path.join(baseDir, "python"),
        UV_NO_CONFIG: "1", UV_PYTHON_PREFERENCE: "only-managed", UV_NO_PROGRESS: "1",
      });

      let downloaded = 0;
      if (!pythonPath) {
        onProgress({ stage: "runtime", fraction: 0 });
        const wheel = path.join(baseDir, "uv.whl");
        downloaded += (await download(UV.url, wheel, { sha256: UV.sha256, onProgress: (f) => onProgress({ stage: "runtime", fraction: f * 0.3 }) })).bytes;
        const uv = path.join(baseDir, "uv.exe");
        unzipEntry(wheel, UV.entry, uv);
        fs.rmSync(wheel, { force: true });
        await run(uv, ["python", "install", PYTHON_VERSION], { env: uvEnv, cwd: baseDir });
        onProgress({ stage: "runtime", fraction: 0.7 });
        await run(uv, ["venv", path.join(baseDir, "venv"), "--python", PYTHON_VERSION, "--clear"], { env: uvEnv, cwd: baseDir });
        onProgress({ stage: "engine", fraction: 0 });
        await run(uv, ["pip", "install", "--python", python, "--index-url", "https://download.pytorch.org/whl/cpu",
          "--extra-index-url", "https://pypi.org/simple", "--index-strategy", "unsafe-best-match", ...PACKAGES], { env: uvEnv, cwd: baseDir });
        pruneBuildFiles(path.join(baseDir, "venv"));
        downloaded += dirSize(path.join(baseDir, "uv-cache")); // compressed Python and wheels, close to the transfer size
        fs.rmSync(path.join(baseDir, "uv-cache"), { recursive: true, force: true });
      }

      const languages = {};
      const skipped = {};
      for (const [lang, model] of Object.entries(MODELS)) {
        const dest = path.join(baseDir, "models", model.file);
        try {
          if (!fs.existsSync(dest)) {
            downloaded += (await download(model.url, dest, { onProgress: (f) => onProgress({ stage: "voices", fraction: f, language: lang }) })).bytes;
          }
          const { speakers } = await ask({ cmd: "speakers", lang });
          if (!speakers.length) throw new Error("no speakers");
          languages[lang] = { speakers, defaultSpeaker: speakers.includes(model.defaultSpeaker) ? model.defaultSpeaker : speakers[0] };
        } catch (e) {
          if (model.required) throw e;
          skipped[lang] = String(e?.message ?? e).slice(0, 300);
          fs.rmSync(dest, { force: true });
        }
      }

      onProgress({ stage: "test", fraction: 0 });
      fs.mkdirSync(cacheDir, { recursive: true });
      const testFile = path.join(cacheDir, "install-test.wav");
      await ask({ cmd: "speak", lang: "ru", text: sileroText(TEST_SENTENCE), speaker: languages.ru.defaultSpeaker, out: testFile });
      if (fs.statSync(testFile).size < 4000) throw new Error("test synthesis produced no audio");
      fs.rmSync(testFile, { force: true });

      const manifest = { engine: "silero", installedAt: new Date().toISOString(), uv: UV.version, python: PYTHON_VERSION, languages, ...(Object.keys(skipped).length ? { skipped } : {}), downloaded, bytes: dirSize(baseDir) };
      fs.writeFileSync(manifestFile, JSON.stringify(manifest, null, 2));
      return manifest;
    })();
    try {
      return await installing;
    } catch (e) {
      await stop();
      throw e;
    } finally {
      installing = null;
    }
  }

  async function uninstall() {
    await stop();
    fs.rmSync(baseDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
  }

  function status() {
    if (installing) return { state: "installing" };
    const manifest = readManifest();
    if (!manifest || !fs.existsSync(python)) return { state: "missing" };
    return { state: "ready", languages: manifest.languages, bytes: manifest.bytes };
  }

  // ------------------------------------------------------------ synthesis

  function pruneCache() {
    const files = fs.readdirSync(cacheDir).map((f) => ({ f, s: fs.statSync(path.join(cacheDir, f)) })).sort((a, b) => a.s.atimeMs - b.s.atimeMs);
    let total = files.reduce((n, x) => n + x.s.size, 0);
    while (total > CACHE_LIMIT && files.length) {
      const old = files.shift();
      fs.rmSync(path.join(cacheDir, old.f), { force: true });
      total -= old.s.size;
    }
  }

  async function synthesize({ text, lang, speaker }) {
    const manifest = readManifest();
    const info = manifest?.languages?.[lang];
    if (!info) throw new Error(`no neural voice for ${lang}`);
    if (typeof text !== "string" || !text.trim() || text.length > MAX_TEXT) throw new Error("invalid text");
    const voice = info.speakers.includes(speaker) ? speaker : info.defaultSpeaker;
    const prepared = sileroText(text);
    fs.mkdirSync(cacheDir, { recursive: true });
    const key = createHash("sha256").update(JSON.stringify([manifest.installedAt, lang, voice, prepared])).digest("hex");
    const file = path.join(cacheDir, `${key}.wav`);
    if (!fs.existsSync(file)) {
      await ask({ cmd: "speak", lang, text: prepared, speaker: voice, out: file });
      if (Math.random() < 0.05) pruneCache();
    }
    return fs.readFileSync(file);
  }

  return { install, uninstall, status, synthesize, stop, baseDir };
}
