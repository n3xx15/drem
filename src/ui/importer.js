import { importCards } from "../core/io/deckFile.js";
import { childFolders, createDeck, createFolder, deckById } from "../core/library.js";
import { t } from "./i18n.js";
import { store } from "./store.js";

const lib = () => store.library;

export function ensureFolderPath(parentId, names) {
  let current = parentId;
  for (const name of names) {
    const existing = childFolders(lib(), current).find((f) => f.name === name);
    current = (existing ?? createFolder(lib(), name, current)).id;
  }
  return current;
}

export function sameLanguage(deck, meta) {
  if (deck.kind !== meta.kind) return false;
  return deck.kind !== "language" || (deck.language.target === meta.language.target && deck.language.native === meta.language.native);
}

export function findExisting(meta, fallbackName) {
  return lib().decks.find((d) => meta.externalId && d.externalId === meta.externalId)
    ?? lib().decks.find((d) => d.name === (meta.name || fallbackName) && sameLanguage(d, meta));
}

/**
 * Applies a parsed import file to the library.
 * target: deck id, "__new" or undefined (find an existing deck by id/name, else create one).
 * folderId: where new decks go; bundleFolder: put a bundle into a sub-folder named after it.
 */
export function applyImport(parsed, { fallbackName, target, folderId = null, bundleFolder = false }) {
  const decks = parsed.decks.filter((d) => d.cards.length || d.errors.length);
  const single = !parsed.bundle && decks.length === 1;
  let root = folderId;
  if (parsed.bundle && bundleFolder) root = ensureFolderPath(root, [parsed.name || fallbackName]);
  const totals = { added: 0, updated: 0, unchanged: 0, decks: 0 };
  let lastDeck = null;
  for (const d of decks) {
    let deck = null;
    if (single && target && target !== "__new") deck = deckById(lib(), target);
    if (!deck && target !== "__new") deck = findExisting(d.deck, fallbackName);
    if (!deck) {
      deck = createDeck({ ...d.deck, name: d.deck.name || fallbackName, folderId: ensureFolderPath(root, d.folder ?? []) });
      lib().decks.push(deck);
      totals.decks++;
    }
    const r = importCards(lib(), deck.id, d.cards);
    totals.added += r.added; totals.updated += r.updated; totals.unchanged += r.unchanged;
    lastDeck = deck;
  }
  return { totals, lastDeck, root, single };
}

export const importSummary = (totals) => [
  t("import.added", { count: totals.added }),
  totals.updated && t("import.updated", { count: totals.updated }),
  totals.unchanged && t("import.unchanged", { count: totals.unchanged }),
  totals.decks && t("import.decksCreated", { count: totals.decks }),
].filter(Boolean).join(" · ");
