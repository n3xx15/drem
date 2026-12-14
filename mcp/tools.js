import { DECK_FORMAT, DECK_FORMAT_VERSION } from "../src/core/app.js";
import { getCardType, cardTypes } from "../src/core/cardTypes/index.js";
import { AppError, describeError } from "../src/core/errors.js";
import { applyChanges, CHANGES_FORMAT, CHANGES_FORMAT_VERSION, MAX_OPERATIONS } from "../src/core/io/changes.js";
import { parseImportFile } from "../src/core/io/deckFile.js";
import { languages } from "../src/core/languages/index.js";
import { cardsOf, deckById, folderPath, stats } from "../src/core/library.js";
import { deckSpeaks } from "../src/core/speech.js";
import { AUTHORING_GUIDE } from "./guide.js";

export const MAX_CARDS_PER_CALL = 1000;
const MAX_LIST = 500;

export class ToolError extends Error {}

const slugify = (s) => String(s ?? "").normalize("NFKD").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);
const identity = (type, content, externalId) => externalId ? `id:${externalId}` : type === "vocab" ? `vocab:${content.term}\u0000${content.translation}` : null;

function summary(card, details = false) {
  const handler = getCardType(card.type);
  return {
    id: card.id,
    externalId: card.externalId,
    type: card.type,
    title: handler.title(card.content),
    answer: handler.subtitle(card.content) || undefined,
    phase: card.progress.phase,
    due: card.progress.due,
    correct: card.progress.correct ?? 0,
    wrong: card.progress.wrong ?? 0,
    ...(card.suspended ? { suspended: true } : {}),
    ...(details ? { fields: handler.toExport(card.content) } : {}),
  };
}

function resolveCard(library, ref) {
  const r = String(ref ?? "").trim();
  const byId = library.cards.find((c) => c.id === r);
  if (byId) return byId.id;
  const hits = library.cards.filter((c) => c.externalId === r);
  if (hits.length === 1) return hits[0].id;
  if (hits.length > 1) throw new ToolError(`Card id "${r}" exists in several decks; use the internal id from drem_get_deck.`);
  throw new ToolError(`No card "${r}". Use the ids from drem_get_deck.`);
}

function checkOperations(list) {
  if (!Array.isArray(list) || !list.length) throw new ToolError("Nothing to change.");
  if (list.length > MAX_OPERATIONS) throw new ToolError(`At most ${MAX_OPERATIONS} changes per call.`);
}

function deckInfo(library, deck) {
  const s = stats(library, deck.id);
  return {
    id: deck.id,
    externalId: deck.externalId,
    name: deck.name,
    kind: deck.kind,
    language: deck.language ?? undefined,
    contentLanguage: deck.kind === "general" ? deck.contentLanguage : undefined,
    speech: deckSpeaks(deck),
    folder: folderPath(library, deck.folderId).map((f) => f.name),
    cards: s.total,
    due: s.due,
    learned: s.learned,
    phases: s.phases.map((p) => p.total),
  };
}

function findDeck(library, ref) {
  const r = String(ref ?? "").trim();
  return deckById(library, r)
    ?? library.decks.find((d) => d.externalId === r)
    ?? library.decks.find((d) => d.name === r)
    ?? library.decks.find((d) => d.name.toLocaleLowerCase() === r.toLocaleLowerCase())
    ?? null;
}

function requireDeck(library, ref) {
  const deck = findDeck(library, ref);
  if (!deck) throw new ToolError(`No deck "${ref}". Call drem_list_library for the available decks.`);
  return deck;
}

function checkCount(cards) {
  if (!Array.isArray(cards) || !cards.length) throw new ToolError("No cards given.");
  if (cards.length > MAX_CARDS_PER_CALL) throw new ToolError(`At most ${MAX_CARDS_PER_CALL} cards per call; split the deck into several calls.`);
}

/** Validation with the app's own parser, so the result matches what the import will accept. */
function validate(file) {
  let parsed;
  try {
    parsed = parseImportFile(JSON.stringify(file), "deck.json");
  } catch (e) {
    throw new ToolError(`The file was rejected: ${describeError(e).message}`);
  }
  if (parsed.bundle) throw new ToolError("Bundles are not supported here; send one deck per call.");
  const d = parsed.decks[0];
  if (d.deck.kind !== "language" && d.cards.some((c) => c.type === "vocab")) {
    throw new ToolError("vocab cards need a language deck (kind \"language\" with a supported language pair); use choice, text or concept cards for general decks.");
  }
  const warnings = [];
  if (file.deck?.kind === "language" && d.deck.kind !== "language") {
    warnings.push(`Unsupported language pair; the deck would be imported as a general deck. Supported codes: ${languages().map((l) => l.code).join(", ")}.`);
  }
  const ids = new Map();
  (file.cards ?? []).forEach((c, i) => {
    if (c?.id == null) return;
    if (ids.has(c.id)) warnings.push(`Card ${i + 1} repeats the id "${c.id}" of card ${ids.get(c.id) + 1}; the later one wins.`);
    else ids.set(c.id, i);
  });
  for (const w of d.warnings ?? []) warnings.push(`"${w.id}" refers to "${w.ref}", which is not in this file (fine if that node already exists in the deck).`);
  return { parsed: d, valid: d.cards.length, errors: d.errors.map((e) => ({ card: e.index + 1, message: e.message })), warnings };
}

function overlap(library, deck, parsedCards) {
  if (!deck) return { updates: 0, unchanged: 0 };
  const existing = new Map();
  for (const c of cardsOf(library, deck.id)) {
    const key = identity(c.type, c.content, c.externalId);
    if (key) existing.set(key, c);
  }
  let updates = 0, unchanged = 0;
  for (const p of parsedCards) {
    const hit = existing.get(identity(p.type, p.content, p.externalId));
    if (!hit) continue;
    if (hit.type === p.type && JSON.stringify(hit.content) === JSON.stringify(p.content)) unchanged++;
    else updates++;
  }
  return { updates, unchanged };
}

const sameLanguage = (deck, meta) => deck.kind === meta.kind
  && (deck.kind !== "language" || (deck.language.target === meta.language.target && deck.language.native === meta.language.native));

const delivery = (found) => found
  ? "DREM imports the file automatically when it is running, otherwise at its next start."
  : "No DREM library was found yet; the file is imported once DREM is installed and started.";

export function createTools(data, { schema } = {}) {
  const load = () => data.readLibrary();

  /** Dry run on a copy with the app's own rules, then queued; the app applies all operations or none. */
  function queueChanges(buildOps, slug) {
    const { found, library } = load();
    const operations = buildOps(library);
    let counts;
    try {
      counts = applyChanges(structuredClone(library), operations);
    } catch (e) {
      if (e instanceof AppError) throw new ToolError(`Nothing was changed. ${e.message}`);
      throw e;
    }
    const file = data.writeInbox(slug, { format: CHANGES_FORMAT, version: CHANGES_FORMAT_VERSION, createdBy: "Claude connector", operations });
    return {
      queued: true, file, changes: counts,
      note: `${delivery(found)} All changes in this call are applied together or not at all; DREM makes a backup first.`,
    };
  }

  function write(file, slug, { validation, targetDeck, found, library }) {
    const { parsed, errors, warnings } = validation;
    const o = overlap(library, targetDeck, parsed.cards);
    const target = data.writeInbox(slug, file);
    return {
      queued: true,
      file: target,
      deck: targetDeck ? { id: targetDeck.id, name: targetDeck.name, existing: true } : { name: parsed.deck.name, existing: false },
      cards: { valid: parsed.cards.length, new: parsed.cards.length - o.updates - o.unchanged, updatesExisting: o.updates, unchanged: o.unchanged, skippedInvalid: errors.length },
      errors: errors.length ? errors : undefined,
      warnings: warnings.length ? warnings : undefined,
      note: delivery(found),
    };
  }

  return {
    getFormat() {
      return {
        format: DECK_FORMAT,
        version: DECK_FORMAT_VERSION,
        cardTypes: cardTypes().map((t) => t.type),
        languages: languages().map((l) => ({ code: l.code, name: l.nativeName })),
        guide: AUTHORING_GUIDE,
        schema,
      };
    },

    listLibrary() {
      const { found, library } = load();
      return {
        libraryFound: found,
        dataDir: data.dataDir,
        folders: library.folders.map((f) => ({ id: f.id, path: folderPath(library, f.id).map((x) => x.name) })),
        decks: library.decks.map((d) => deckInfo(library, d)),
        pendingImports: data.pendingFiles(),
      };
    },

    getDeck({ deck: ref, offset = 0, limit = 200, details = false }) {
      const { library } = load();
      const deck = requireDeck(library, ref);
      const all = cardsOf(library, deck.id);
      const n = Math.min(Math.max(1, limit), MAX_LIST);
      return { deck: deckInfo(library, deck), total: all.length, offset, cards: all.slice(offset, offset + n).map((c) => summary(c, details)) };
    },

    weakCards({ deck: ref, limit = 30 } = {}) {
      const { library } = load();
      const scope = ref ? requireDeck(library, ref).id : null;
      const names = new Map(library.decks.map((d) => [d.id, d.name]));
      const weak = cardsOf(library, scope)
        .filter((c) => !c.suspended && (c.progress.wrong ?? 0) > 0)
        .map((c) => ({ c, rate: c.progress.wrong / (c.progress.wrong + (c.progress.correct ?? 0)) }))
        .sort((a, b) => b.c.progress.wrong - a.c.progress.wrong || b.rate - a.rate || a.c.progress.phase - b.c.progress.phase)
        .slice(0, Math.min(Math.max(1, limit), MAX_LIST))
        .map(({ c, rate }) => ({ deck: names.get(c.deckId), ...summary(c), errorRate: Math.round(rate * 100) / 100 }));
      return { cards: weak };
    },

    validateDeck({ file }) {
      checkCount(file?.cards);
      const { parsed, valid, errors, warnings } = validate(file);
      return { valid, invalid: errors.length, deck: parsed.deck.name || null, kind: parsed.deck.kind, errors, warnings };
    },

    createDeck({ file, folder = [], skipInvalid = false }) {
      checkCount(file?.cards);
      if (!String(file?.deck?.name ?? "").trim()) throw new ToolError("deck.name is required.");
      const validation = validate(file);
      if (!validation.valid) throw new ToolError(`No valid cards: ${JSON.stringify(validation.errors.slice(0, 20))}`);
      if (validation.errors.length && !skipInvalid) {
        return { queued: false, reason: "Some cards are invalid. Fix them and call again, or pass skipInvalid: true.", errors: validation.errors, warnings: validation.warnings };
      }
      const { found, library } = load();
      const meta = validation.parsed.deck;
      const targetDeck = library.decks.find((d) => meta.externalId && d.externalId === meta.externalId)
        ?? library.decks.find((d) => d.name === meta.name && sameLanguage(d, meta)) ?? null;
      const cleanFolder = folder.map((s) => String(s).trim()).filter(Boolean);
      const out = { format: DECK_FORMAT, version: DECK_FORMAT_VERSION, deck: file.deck, cards: file.cards, inbox: { folder: cleanFolder, createdBy: "Claude connector" } };
      return write(out, slugify(meta.externalId || meta.name), { validation, targetDeck, found, library });
    },

    setProgress({ changes }) {
      checkOperations(changes);
      return queueChanges((library) => changes.map((c) => ({
        op: "setProgress", card: resolveCard(library, c.card),
        ...Object.fromEntries(["phase", "due", "reset", "suspended"].filter((k) => c[k] !== undefined).map((k) => [k, c[k]])),
      })), "progress");
    },

    updateCards({ cards: edits }) {
      checkOperations(edits);
      return queueChanges((library) => edits.map((e) => ({ op: "updateCard", card: resolveCard(library, e.card), fields: e.fields })), "edit");
    },

    deleteCards({ cards: refs }) {
      checkOperations(refs);
      return queueChanges((library) => refs.map((r) => ({ op: "deleteCard", card: resolveCard(library, r) })), "delete");
    },

    updateDeck({ deck: ref, name, folder, description, speech }) {
      if (name === undefined && folder === undefined && description === undefined && speech === undefined) throw new ToolError("Nothing to change.");
      return queueChanges((library) => [{ op: "updateDeck", deck: requireDeck(library, ref).id, name, folder, description, speech }], "deck");
    },

    addCards({ deck: ref, cards, skipInvalid = false }) {
      checkCount(cards);
      const { found, library } = load();
      const deck = requireDeck(library, ref);
      const meta = Object.fromEntries(Object.entries({
        id: deck.externalId,
        name: deck.name,
        kind: deck.kind,
        language: deck.language ?? undefined,
        contentLanguage: deck.kind === "general" ? deck.contentLanguage : undefined,
      }).filter(([, v]) => v !== undefined));
      const file = { format: DECK_FORMAT, version: DECK_FORMAT_VERSION, deck: meta, cards };
      const validation = validate(file);
      if (!validation.valid) throw new ToolError(`No valid cards: ${JSON.stringify(validation.errors.slice(0, 20))}`);
      if (validation.errors.length && !skipInvalid) {
        return { queued: false, reason: "Some cards are invalid. Fix them and call again, or pass skipInvalid: true.", errors: validation.errors, warnings: validation.warnings };
      }
      const out = { ...file, inbox: { deckId: deck.id, createdBy: "Claude connector" } };
      return write(out, slugify(deck.externalId || deck.name), { validation, targetDeck: deck, found, library });
    },
  };
}
