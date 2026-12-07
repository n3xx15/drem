import { randomBytes } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { emptyLibrary } from "../src/core/library.js";
import { migrate } from "../src/core/migrations.js";

export const INBOX_FORMAT_HINT = "inbox";
const MAX_LIBRARY_BYTES = 200 * 1024 * 1024;

/** Same folder the app uses; the name is fixed and independent of the product name. */
export function defaultDataDir(env = process.env, platform = process.platform) {
  if (env.RECALLO_DATA_DIR) return env.RECALLO_DATA_DIR;
  const home = os.homedir();
  if (platform === "win32") return path.join(env.APPDATA || path.join(home, "AppData", "Roaming"), "Lernsystem");
  if (platform === "darwin") return path.join(home, "Library", "Application Support", "Lernsystem");
  return path.join(env.XDG_CONFIG_HOME || path.join(home, ".config"), "Lernsystem");
}

export function createDataAccess(dataDir) {
  const libraryFile = path.join(dataDir, "library.json");
  const inboxDir = path.join(dataDir, "inbox");

  /** Read only: the app owns library.json, the connector never writes it. */
  function readLibrary() {
    if (!fs.existsSync(libraryFile)) return { found: false, library: emptyLibrary() };
    if (fs.statSync(libraryFile).size > MAX_LIBRARY_BYTES) throw new Error("library.json is unexpectedly large");
    const { library } = migrate(JSON.parse(fs.readFileSync(libraryFile, "utf8")));
    return { found: true, library };
  }

  function pendingFiles() {
    if (!fs.existsSync(inboxDir)) return [];
    return fs.readdirSync(inboxDir, { withFileTypes: true })
      .filter((e) => e.isFile() && /^[^.].*\.json$/i.test(e.name))
      .map((e) => {
        try {
          const data = JSON.parse(fs.readFileSync(path.join(inboxDir, e.name), "utf8"));
          if (Array.isArray(data.operations)) return { file: e.name, changes: data.operations.length };
          return { file: e.name, deck: data.deck?.name ?? null, cards: Array.isArray(data.cards) ? data.cards.length : 0 };
        } catch {
          return { file: e.name, deck: null, cards: 0 };
        }
      });
  }

  /** Atomic: written under a dot name the app ignores, then renamed. */
  function writeInbox(slug, data) {
    fs.mkdirSync(inboxDir, { recursive: true });
    const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\..*/, "").replace("T", "-");
    const name = `${stamp}-${slug || "deck"}-${randomBytes(3).toString("hex")}.json`;
    const tmp = path.join(inboxDir, `.${name}.tmp`);
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2) + "\n", { encoding: "utf8", flag: "wx" });
    const target = path.join(inboxDir, name);
    fs.renameSync(tmp, target);
    return target;
  }

  return { dataDir, libraryFile, inboxDir, readLibrary, pendingFiles, writeInbox };
}
