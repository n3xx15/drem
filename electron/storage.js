import fs from "node:fs";
import path from "node:path";

const KEEP_DAILY_BACKUPS = 14;
const KEEP_CHANGE_BACKUPS = 20;

export function createStorage({ dataDir, legacyFile }) {
  const file = path.join(dataDir, "library.json");
  const backupDir = path.join(dataDir, "backups");

  const ensureDirs = () => fs.mkdirSync(backupDir, { recursive: true });
  const stamp = () => new Date().toISOString().slice(0, 10);

  function backup(label) {
    if (!fs.existsSync(file)) return null;
    ensureDirs();
    const target = path.join(backupDir, `library-${label}.json`);
    if (!fs.existsSync(target)) fs.copyFileSync(file, target);
    return target;
  }

  function pruneDailyBackups() {
    const daily = fs.readdirSync(backupDir).filter((f) => /^library-\d{4}-\d{2}-\d{2}\.json$/.test(f)).sort();
    while (daily.length > KEEP_DAILY_BACKUPS) fs.unlinkSync(path.join(backupDir, daily.shift()));
  }

  function readJson(p) {
    try {
      return { data: JSON.parse(fs.readFileSync(p, "utf8")) };
    } catch (e) {
      const quarantined = `${p}.damaged-${Date.now()}`;
      fs.copyFileSync(p, quarantined);
      return { error: { code: "damagedFile", params: { file: path.basename(quarantined) } } };
    }
  }

  return {
    file,
    dataDir,

    /** Current data, else data of the former Vokabeltrainer (read only, never modified). */
    load() {
      ensureDirs();
      if (fs.existsSync(file)) return { source: "current", ...readJson(file) };
      if (legacyFile && fs.existsSync(legacyFile)) return { source: "legacy", ...readJson(legacyFile) };
      return { source: "none", data: null };
    },

    /** Atomic write: temp file, flush, rename. */
    save(data) {
      ensureDirs();
      const tmp = `${file}.tmp`;
      const fd = fs.openSync(tmp, "w");
      try {
        fs.writeSync(fd, JSON.stringify(data));
        fs.fsyncSync(fd);
      } finally {
        fs.closeSync(fd);
      }
      fs.renameSync(tmp, file);
    },

    dailyBackup() {
      ensureDirs();
      backup(stamp());
      pruneDailyBackups();
    },

    /** Before external changes (Claude connector) are applied; the last 20 are kept. */
    backupBeforeChanges() {
      const target = backup(`before-changes-${new Date().toISOString().replace(/[:.]/g, "-")}`);
      const old = fs.readdirSync(backupDir).filter((f) => f.startsWith("library-before-changes-")).sort();
      while (old.length > KEEP_CHANGE_BACKUPS) fs.unlinkSync(path.join(backupDir, old.shift()));
      return target;
    },

    backupBeforeMigration(fromVersion) {
      return backup(`before-schema-${fromVersion}-${stamp()}`);
    },
  };
}
