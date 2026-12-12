import { app, BrowserWindow, dialog, ipcMain, Menu, nativeTheme, net, protocol, session, shell } from "electron";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { APP_NAME, SCHEMA_VERSION } from "../src/core/app.js";
import { createInbox } from "./inbox.js";
import { createStorage } from "./storage.js";
import { createSilero, LANGUAGES as SILERO_LANGUAGES } from "./speech/silero.js";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const UI_DIR = path.join(ROOT, "src");
const SCHEME = "app";
const ORIGIN = `${SCHEME}://drem`;
const MAX_IMPORT_BYTES = 20 * 1024 * 1024;

// The data folder name is fixed and independent of the product name, so renames never lose data.
const DATA_DIR = process.env.DREM_DATA_DIR || path.join(app.getPath("appData"), "Lernsystem");
const LEGACY_FILE = path.join(app.getPath("appData"), "Vokabeltrainer", "vokabeln.json");
app.setName(APP_NAME);
app.setPath("userData", DATA_DIR);

const storage = createStorage({ dataDir: DATA_DIR, legacyFile: LEGACY_FILE });
const inbox = createInbox({ dataDir: DATA_DIR, maxBytes: MAX_IMPORT_BYTES });
// Neural voices are large (~1 GB) and machine-specific: local, not roaming app data.
const SPEECH_DIR = process.env.DREM_SPEECH_DIR || path.join(process.env.LOCALAPPDATA || app.getPath("userData"), "DREM", "speech");
const silero = createSilero({ baseDir: SPEECH_DIR, script: fs.readFileSync(path.join(ROOT, "electron", "speech", "drem_tts.py"), "utf8") });

const CSP = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "media-src blob:",
  "font-src 'self'",
  "connect-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join("; ");

protocol.registerSchemesAsPrivileged([
  { scheme: SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true } },
]);

let win = null;

/** Serves files from the UI folder only; anything resolving outside of it is rejected. */
function serveApp(request) {
  const { pathname } = new URL(request.url);
  const resolved = path.normalize(path.join(UI_DIR, decodeURIComponent(pathname)));
  if (!resolved.startsWith(UI_DIR + path.sep)) return new Response("Forbidden", { status: 403 });
  return net.fetch(pathToFileURL(resolved).toString()).then((res) => {
    const headers = new Headers(res.headers);
    headers.set("Content-Security-Policy", CSP);
    headers.set("X-Content-Type-Options", "nosniff");
    if (resolved.endsWith(".js")) headers.set("Content-Type", "text/javascript; charset=utf-8");
    return new Response(res.body, { status: res.status, headers });
  }, () => new Response("Not found", { status: 404 }));
}

function hardenSession(ses) {
  // Offline by design: every network request leaving the app is cancelled.
  ses.webRequest.onBeforeRequest({ urls: ["http://*/*", "https://*/*", "ws://*/*", "wss://*/*", "ftp://*/*"] }, (_d, cb) => cb({ cancel: true }));
  // Chromium fetches Hunspell dictionaries from Google outside webRequest (Linux/macOS); spell checking is unused anyway.
  ses.setSpellCheckerEnabled(false);
  ses.setSpellCheckerDictionaryDownloadURL("app://drem/no-dictionaries/");
  ses.setPermissionRequestHandler((_wc, _perm, cb) => cb(false));
  ses.setPermissionCheckHandler(() => false);
  ses.on("will-download", (e) => e.preventDefault());
}

function createWindow() {
  win = new BrowserWindow({
    width: 1200, height: 800, minWidth: 420, minHeight: 560,
    title: APP_NAME,
    show: false,
    backgroundColor: nativeTheme.shouldUseDarkColors ? "#202020" : "#f3f3f3",
    icon: path.join(ROOT, "build", "icon.png"),
    webPreferences: {
      preload: path.join(ROOT, "electron", "preload.cjs"),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      webSecurity: true,
      spellcheck: false,
      devTools: !app.isPackaged,
    },
  });
  win.once("ready-to-show", () => win.show());
  win.on("focus", notifyInbox);
  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  win.webContents.on("will-navigate", (e, url) => { if (!url.startsWith(ORIGIN)) e.preventDefault(); });
  win.webContents.on("will-attach-webview", (e) => e.preventDefault());
  win.loadURL(`${ORIGIN}/index.html`);
}

// ---------------------------------------------------------------- IPC

function handle(channel, fn) {
  ipcMain.handle(channel, (event, ...args) => {
    if (!event.senderFrame || !event.senderFrame.url.startsWith(`${ORIGIN}/`)) throw new Error("Untrusted sender");
    return fn(...args);
  });
}

handle("library:load", () => {
  const result = storage.load();
  const version = result.data?.schemaVersion ?? result.data?.version ?? 0;
  if (result.source === "current" && result.data && version < SCHEMA_VERSION) storage.backupBeforeMigration(version);
  return result;
});

handle("library:save", (data) => {
  if (!data || typeof data !== "object" || data.schemaVersion !== SCHEMA_VERSION) throw new Error("Invalid library data");
  storage.save(data);
  return true;
});

handle("file:open", async ({ title, extensions, filterName, allFilesName }) => {
  const r = await dialog.showOpenDialog(win, {
    title, properties: ["openFile"],
    filters: [{ name: filterName, extensions }, { name: allFilesName, extensions: ["*"] }],
  });
  if (r.canceled || !r.filePaths.length) return null;
  const p = r.filePaths[0];
  if (fs.statSync(p).size > MAX_IMPORT_BYTES) return { error: { code: "fileTooLarge", params: { limit: 20 } } };
  return { name: path.basename(p), bytes: new Uint8Array(fs.readFileSync(p)) };
});

handle("file:save", async ({ title, defaultName, variants }) => {
  const r = await dialog.showSaveDialog(win, {
    title, defaultPath: defaultName,
    filters: variants.map((v) => ({ name: v.label, extensions: [v.extension] })),
  });
  if (r.canceled || !r.filePath) return null;
  const ext = path.extname(r.filePath).slice(1).toLowerCase();
  const variant = variants.find((v) => v.extension === ext) ?? variants[0];
  fs.writeFileSync(r.filePath, (variant.bom ? "﻿" : "") + variant.content, "utf8");
  return r.filePath;
});

handle("app:info", () => ({
  name: APP_NAME, version: app.getVersion(), dataFile: storage.file, inboxDir: inbox.dir, platform: process.platform,
  systemLanguages: app.getPreferredSystemLanguages(),
}));
handle("app:openDataDir", () => shell.openPath(DATA_DIR));
handle("app:openInbox", () => shell.openPath(inbox.dir));

handle("inbox:list", () => {
  const files = inbox.list();
  if (files.some((f) => /"format"\s*:\s*"drem\.changes"/.test(f.text))) storage.backupBeforeChanges();
  return files;
});
handle("inbox:finish", (results) => inbox.finish(results));

handle("speech:status", () => silero.status());
handle("speech:install", async () => {
  try {
    return { ok: true, status: await silero.install((p) => win?.webContents.send("speech:progress", p)) };
  } catch (e) {
    return { ok: false, error: String(e?.message ?? e).slice(0, 2000) };
  }
});
handle("speech:uninstall", async () => { await silero.uninstall(); return silero.status(); });
handle("speech:synthesize", async (req) => {
  const { text, lang, speaker } = req ?? {};
  if (typeof text !== "string" || !SILERO_LANGUAGES.includes(lang) || (speaker != null && !/^[a-z0-9_]{1,40}$/.test(speaker))) throw new Error("invalid speech request");
  return new Uint8Array(await silero.synthesize({ text, lang, speaker }));
});

function notifyInbox() {
  if (win && !win.isDestroyed()) win.webContents.send("inbox:changed");
}

// ---------------------------------------------------------------- lifecycle

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (!win) return;
    if (win.isMinimized()) win.restore();
    win.focus();
  });
  app.whenReady().then(() => {
    Menu.setApplicationMenu(null);
    hardenSession(session.defaultSession);
    protocol.handle(SCHEME, serveApp);
    storage.dailyBackup();
    createWindow();
    inbox.start(notifyInbox);
  });
  app.on("web-contents-created", (_e, contents) => {
    contents.on("will-attach-webview", (e) => e.preventDefault());
    contents.setWindowOpenHandler(() => ({ action: "deny" }));
  });
  app.on("window-all-closed", () => app.quit());
  app.on("will-quit", () => silero.stop());
}
