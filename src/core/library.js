import { SCHEMA_VERSION } from "./app.js";
import { today as todayIso } from "./dates.js";
import { uid } from "./random.js";
import { scenarioUnlocked } from "./cardTypes/scenario.js";
import { isDue, newProgress } from "./scheduler.js";
import { PHASES, withDefaults } from "./settings.js";

export function emptyLibrary() {
  return { schemaVersion: SCHEMA_VERSION, settings: withDefaults({}), folders: [], decks: [], cards: [] };
}

export function createDeck({ name, kind = "language", language = null, contentLanguage = "de", description = "", tags = [], source, externalId, folderId = null, speech, stages }, today = todayIso()) {
  const deck = {
    id: uid(), name: String(name).trim(), kind, folderId,
    language: kind === "language" ? { target: language.target, native: language.native } : null,
    contentLanguage: kind === "language" ? language.native : contentLanguage,
    description, tags, createdAt: today, updatedAt: today,
  };
  if (typeof speech === "boolean") deck.speech = speech;
  if (stages?.length) deck.stages = stages;
  if (source) deck.source = source;
  if (externalId) deck.externalId = externalId;
  return deck;
}

export function createCard(deckId, type, content, { externalId, tags = [], source, progress } = {}, today = todayIso()) {
  const card = {
    id: uid(), deckId, type, content, tags, suspended: false,
    progress: progress ?? newProgress(today), state: {}, createdAt: today, updatedAt: today,
  };
  if (externalId) card.externalId = externalId;
  if (source) card.source = source;
  return card;
}

/** Languages relevant for a deck: target (being learned), native (translations), content (questions). */
export function deckLanguages(deck) {
  if (deck.kind === "language") {
    return { target: deck.language.target, native: deck.language.native, content: deck.language.native };
  }
  const c = deck.contentLanguage || "de";
  return { target: c, native: c, content: c };
}

/** Decks whose cards may serve as wrong options for cards of `deck`. */
export function compatibleDeckIds(library, deck) {
  if (deck.kind !== "language") return new Set([deck.id]);
  return new Set(library.decks
    .filter((d) => d.kind === "language" && d.language.target === deck.language.target && d.language.native === deck.language.native)
    .map((d) => d.id));
}

/** scope: a deck id, a collection of deck ids, or null for everything. */
function inScope(scope) {
  if (scope == null) return () => true;
  if (typeof scope === "string") return (c) => c.deckId === scope;
  const ids = scope instanceof Set ? scope : new Set(scope);
  return (c) => ids.has(c.deckId);
}

export const cardsOf = (library, scope) => library.cards.filter(inScope(scope));
export const activeCards = (library, scope) => cardsOf(library, scope).filter((c) => !c.suspended);
export const deckById = (library, id) => library.decks.find((d) => d.id === id) ?? null;

export function stats(library, scope, today = todayIso()) {
  const cards = activeCards(library, scope);
  const phases = PHASES.map((phase) => ({ phase, total: 0, due: 0 }));
  const byType = {};
  let next = null;
  for (const c of cards) {
    const p = phases[c.progress.phase - 1];
    p.total++;
    byType[c.type] = (byType[c.type] ?? 0) + 1;
    if (isDue(c.progress, today) && (c.type !== "scenario" || scenarioUnlocked(c, library.cards))) p.due++;
    else if (c.progress.due && (!next || c.progress.due < next)) next = c.progress.due;
  }
  return {
    total: cards.length,
    due: phases.reduce((n, p) => n + p.due, 0),
    learned: phases[5].total,
    suspended: cardsOf(library, scope).length - cards.length,
    phases, byType, next,
  };
}

export function removeDeck(library, deckId) {
  library.decks = library.decks.filter((d) => d.id !== deckId);
  library.cards = library.cards.filter((c) => c.deckId !== deckId);
}

// ---------------------------------------------------------------- folders

export function createFolder(library, name, parentId = null, today = todayIso()) {
  const folder = { id: uid(), name: String(name).trim(), parentId, createdAt: today };
  library.folders.push(folder);
  return folder;
}

export const folderById = (library, id) => library.folders.find((f) => f.id === id) ?? null;
export const childFolders = (library, parentId) => library.folders.filter((f) => (f.parentId ?? null) === parentId);
export const decksIn = (library, folderId) => library.decks.filter((d) => (d.folderId ?? null) === folderId);

export function isInside(library, folderId, ancestorId) {
  for (let f = folderById(library, folderId); f; f = folderById(library, f.parentId)) {
    if (f.id === ancestorId) return true;
  }
  return false;
}

/** All deck ids inside a folder, including nested folders. */
export function deckIdsUnder(library, folderId) {
  return library.decks.filter((d) => d.folderId && (d.folderId === folderId || isInside(library, d.folderId, folderId))).map((d) => d.id);
}

export function folderPath(library, folderId) {
  const path = [];
  for (let f = folderById(library, folderId); f; f = folderById(library, f.parentId)) path.unshift(f);
  return path;
}

/** Folder for a path of names below parentId; missing folders are created. */
export function ensureFolderPath(library, parentId, names) {
  let current = parentId;
  for (const name of names) {
    const existing = childFolders(library, current).find((f) => f.name === name);
    current = (existing ?? createFolder(library, name, current)).id;
  }
  return current;
}

export function moveDeck(library, deckId, folderId) {
  const deck = deckById(library, deckId);
  if (deck) deck.folderId = folderId ?? null;
}

/** Moves a folder; refuses to move a folder into itself or one of its descendants. */
export function moveFolder(library, folderId, parentId) {
  if (parentId && (parentId === folderId || isInside(library, parentId, folderId))) return false;
  const folder = folderById(library, folderId);
  if (!folder) return false;
  folder.parentId = parentId ?? null;
  return true;
}

/** Removes a folder; its decks and subfolders move up to the parent folder. */
export function removeFolder(library, folderId) {
  const folder = folderById(library, folderId);
  if (!folder) return;
  for (const d of decksIn(library, folderId)) d.folderId = folder.parentId ?? null;
  for (const f of childFolders(library, folderId)) f.parentId = folder.parentId ?? null;
  library.folders = library.folders.filter((f) => f.id !== folderId);
}
