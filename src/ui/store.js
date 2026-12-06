import { emptyLibrary } from "../core/library.js";
import { migrate } from "../core/migrations.js";

// Browser fallback keeps the UI usable outside Electron (development only).
const api = window.recallo ?? {
  loadLibrary: async () => ({ source: "none", data: JSON.parse(localStorage.getItem("recallo") || "null") }),
  saveLibrary: async (d) => localStorage.setItem("recallo", JSON.stringify(d)),
  openFile: async () => null,
  saveFile: async () => null,
  info: async () => ({ name: "Recallo", version: "dev", dataFile: "localStorage" }),
  openDataDir: async () => {},
};

const listeners = new Set();
let saveTimer = null;

export const store = {
  api,
  library: null,
  info: {},
  view: { name: "home", deckId: null, folderId: null, tab: "cards", search: "", typeFilter: "" },
  expanded: new Set(),
  session: null,
  hostKeyMap: null,

  /** Loads data, migrating older schemas. Returns notices for the user. */
  async init() {
    this.info = await api.info().catch(() => ({}));
    const notices = [];
    const result = await api.loadLibrary();
    if (result.error) notices.push(result.error);
    if (result.data) {
      try {
        const { library, from } = migrate(result.data);
        this.library = library;
        if (result.source === "legacy") notices.push("Deine Daten aus dem Vokabeltrainer wurden übernommen.");
        else if (from && from !== library.schemaVersion) notices.push("Deine Daten wurden auf das neue Format aktualisiert. Eine Sicherung liegt im Ordner „backups“.");
        await this.saveNow();
      } catch (e) {
        notices.push(e.message);
        this.library = emptyLibrary();
        this.readOnly = true;
      }
    }
    return { notices, isNew: !result.data };
  },

  save() {
    if (this.readOnly) return;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => this.saveNow(), 250);
  },

  async saveNow() {
    clearTimeout(saveTimer);
    if (!this.readOnly) await api.saveLibrary(this.library);
  },

  subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  emit() { for (const fn of listeners) fn(); },

  go(name, extra = {}) {
    Object.assign(this.view, { name }, extra);
    this.emit();
  },

  /** Persists and re-renders after a mutation. */
  commit() {
    this.save();
    this.emit();
  },
};

window.addEventListener("beforeunload", () => { if (saveTimer) store.saveNow(); });
