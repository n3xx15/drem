import { describeError } from "../core/errors.js";
import { parseImportFile } from "../core/io/deckFile.js";
import { deckById } from "../core/library.js";
import { toast } from "./components/overlay.js";
import { errorText, t } from "./i18n.js";
import { applyImport, ensureFolderPath, importSummary } from "./importer.js";
import { store } from "./store.js";

let running = false;
let again = false;
let deferred = false;

const canImport = () => store.library && !store.readOnly && store.view.name !== "study";

function importOne({ name, text }) {
  const parsed = parseImportFile(text, name);
  const hints = JSON.parse(text)?.inbox ?? {};
  const fallbackName = name.replace(/^\d{8}-\d{6}-/, "").replace(/(-[0-9a-f]{6})?\.json$/i, "");
  const target = typeof hints.deckId === "string" && deckById(store.library, hints.deckId) ? hints.deckId : undefined;
  const folder = Array.isArray(hints.folder) ? hints.folder.map(String).map((s) => s.trim()).filter(Boolean).slice(0, 8) : [];
  const folderId = folder.length ? ensureFolderPath(null, folder) : null;
  const { totals, lastDeck } = applyImport(parsed, { fallbackName, target, folderId, bundleFolder: parsed.bundle });
  if (folderId) store.expanded.add(folderId);
  const errors = parsed.decks.reduce((n, d) => n + d.errors.length, 0);
  return { totals, deckName: lastDeck?.name ?? fallbackName, errors };
}

/** Imports everything waiting in the inbox. Deferred while studying so a running session stays untouched. */
export async function processInbox() {
  if (!store.api.inbox) return;
  if (!canImport()) { deferred = true; return; }
  if (running) { again = true; return; }
  running = true;
  deferred = false;
  try {
    const files = await store.api.inbox.list();
    if (!files.length) return;
    const results = [];
    const messages = [];
    for (const file of files) {
      try {
        const r = importOne(file);
        results.push({ name: file.name, ok: true });
        messages.push(t("inbox.imported", { name: r.deckName, summary: importSummary(r.totals) })
          + (r.errors ? ` · ${t("import.errorCount", { count: r.errors })}` : ""));
      } catch (e) {
        results.push({ name: file.name, ok: false });
        messages.push(t("inbox.failed", { file: file.name, message: errorText(e instanceof SyntaxError ? e : describeError(e)) }));
      }
    }
    if (results.some((r) => r.ok)) await store.saveNow();
    await store.api.inbox.finish(results);
    store.emit();
    messages.forEach((m, i) => setTimeout(() => toast(m, 7000), i * 400));
  } finally {
    running = false;
    if (again) { again = false; processInbox(); }
  }
}

export function startInbox() {
  if (!store.api.inbox) return;
  store.api.inbox.onChanged(() => processInbox());
  store.subscribe(() => { if (deferred && canImport()) processInbox(); });
  processInbox();
}
