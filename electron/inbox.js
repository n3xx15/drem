import fs from "node:fs";
import path from "node:path";

// Files dropped here (by the Claude connector or by hand) are imported by the renderer.
const PENDING = /^[^.].*\.json$/i;
const MAX_FILES_PER_RUN = 20;
const KEEP_IMPORTED_DAYS = 30;

export function createInbox({ dataDir, maxBytes }) {
  const dir = path.join(dataDir, "inbox");
  const importedDir = path.join(dir, "imported");
  const failedDir = path.join(dir, "failed");
  let watcher = null;

  const ensure = () => [dir, importedDir, failedDir].forEach((d) => fs.mkdirSync(d, { recursive: true }));

  function moveTo(targetDir, name) {
    const from = path.join(dir, name);
    if (!fs.existsSync(from)) return;
    let to = path.join(targetDir, name);
    for (let i = 2; fs.existsSync(to); i++) to = path.join(targetDir, name.replace(/\.json$/i, `-${i}.json`));
    fs.renameSync(from, to);
  }

  function pruneImported() {
    const limit = Date.now() - KEEP_IMPORTED_DAYS * 86400000;
    for (const name of fs.readdirSync(importedDir)) {
      const p = path.join(importedDir, name);
      if (fs.statSync(p).mtimeMs < limit) fs.unlinkSync(p);
    }
  }

  return {
    dir,

    start(onChange) {
      ensure();
      pruneImported();
      let timer = null;
      try {
        watcher = fs.watch(dir, (_event, name) => {
          if (name && !PENDING.test(name)) return;
          clearTimeout(timer);
          timer = setTimeout(onChange, 300);
        });
        watcher.on("error", () => {});
      } catch {
        watcher = null; // still imported at start and on window focus
      }
    },

    stop() { watcher?.close(); },

    /** Pending files, oldest first; oversized files are moved to failed/ right away. */
    list() {
      ensure();
      const out = [];
      for (const name of fs.readdirSync(dir).filter((n) => PENDING.test(n)).sort()) {
        const p = path.join(dir, name);
        const stat = fs.statSync(p);
        if (!stat.isFile()) continue;
        if (stat.size > maxBytes) { moveTo(failedDir, name); continue; }
        out.push({ name, text: fs.readFileSync(p, "utf8") });
        if (out.length >= MAX_FILES_PER_RUN) break;
      }
      return out;
    },

    /** results: [{ name, ok }]; names are re-checked so the renderer cannot move other files. */
    finish(results) {
      if (!Array.isArray(results)) return;
      for (const r of results) {
        const name = String(r?.name ?? "");
        if (path.basename(name) !== name || !PENDING.test(name)) continue;
        moveTo(r.ok ? importedDir : failedDir, name);
      }
    },
  };
}
