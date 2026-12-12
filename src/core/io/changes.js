import { getCardType } from "../cardTypes/index.js";
import { today as todayIso } from "../dates.js";
import { isFormat } from "../app.js";
import { AppError } from "../errors.js";
import { deckById, ensureFolderPath } from "../library.js";
import { dueDate, MAX_PHASE, newProgress } from "../scheduler.js";

export const CHANGES_FORMAT = "drem.changes";
export const CHANGES_FORMAT_VERSION = 1;
export const MAX_OPERATIONS = 2000;

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

const fail = (code, params, message) => new AppError(code, params, message);

/** Checks the envelope; operations themselves are checked against the library in applyChanges. */
export function readChanges(data) {
  if (!isFormat(data?.format, "changes")) throw fail("unknownFormat", { format: String(data?.format) }, `unknown format "${data?.format}"`);
  if (data.version > CHANGES_FORMAT_VERSION) {
    throw fail("newerFormat", { version: data.version, supported: CHANGES_FORMAT_VERSION }, `format version ${data.version} is newer than supported`);
  }
  const ops = data.operations;
  if (!Array.isArray(ops) || !ops.length) throw fail("noOperations", {}, "no operations");
  if (ops.length > MAX_OPERATIONS) throw fail("tooManyOperations", { max: MAX_OPERATIONS }, `at most ${MAX_OPERATIONS} operations`);
  return ops;
}

function progressFor(card, op, settings, today) {
  if (op.reset) return newProgress(today);
  const p = { ...card.progress };
  if (op.phase !== undefined) {
    if (!Number.isInteger(op.phase) || op.phase < 1 || op.phase > MAX_PHASE) throw fail("invalidPhase", { max: MAX_PHASE }, `phase must be 1–${MAX_PHASE}`);
    p.phase = op.phase;
    p.due = op.phase === 1 ? today : dueDate(settings, op.phase, today);
  }
  if (op.due !== undefined) {
    if (op.due === "today") p.due = today;
    else if (op.due === null && p.phase === MAX_PHASE) p.due = null;
    else if (typeof op.due === "string" && ISO_DATE.test(op.due) && !Number.isNaN(Date.parse(op.due))) p.due = op.due;
    else throw fail("invalidDue", { due: String(op.due) }, `invalid due date "${op.due}" (YYYY-MM-DD, "today", or null in phase ${MAX_PHASE})`);
  }
  return p;
}

function plan(library, op, settings, today) {
  const card = () => {
    const c = library.cards.find((x) => x.id === op.card);
    if (!c) throw fail("cardNotFound", { id: String(op.card) }, `card "${op.card}" not found`);
    return c;
  };
  const deck = () => {
    const d = deckById(library, op.deck);
    if (!d) throw fail("deckNotFound", { id: String(op.deck) }, `deck "${op.deck}" not found`);
    return d;
  };
  switch (op?.op) {
    case "setProgress": {
      const c = card();
      const progress = progressFor(c, op, settings, today);
      if (op.suspended !== undefined && typeof op.suspended !== "boolean") throw fail("invalidValue", { field: "suspended" }, "suspended must be true or false");
      return { kind: "progress", run: () => { c.progress = progress; if (op.suspended !== undefined) c.suspended = op.suspended; } };
    }
    case "updateCard": {
      const c = card();
      const type = op.fields?.type ? String(op.fields.type) : c.type;
      const handler = getCardType(type);
      if (!handler) throw fail("unknownType", { type }, `unknown type "${type}"`);
      if (type === "vocab" && deckById(library, c.deckId)?.kind !== "language") throw fail("vocabNeedsLanguage", {}, "vocab cards need a language deck");
      const base = type === c.type ? getCardType(c.type).toExport(c.content) : {};
      const { type: _t, id: _i, progress: _p, ...fields } = op.fields ?? {};
      const content = handler.fromImport({ ...base, ...fields });
      return { kind: "content", run: () => Object.assign(c, { type, content, updatedAt: today }) };
    }
    case "deleteCard": {
      const c = card();
      return { kind: "deleted", run: () => { library.cards = library.cards.filter((x) => x !== c); } };
    }
    case "updateDeck": {
      const d = deck();
      const name = op.name === undefined ? d.name : String(op.name).trim();
      if (!name) throw fail("emptyName", {}, "name must not be empty");
      const folder = op.folder === undefined ? undefined : (Array.isArray(op.folder) ? op.folder : []).map((s) => String(s).trim()).filter(Boolean);
      return {
        kind: "decks",
        run: () => {
          d.name = name;
          if (op.description !== undefined) d.description = String(op.description);
          if (typeof op.speech === "boolean") d.speech = op.speech;
          if (folder) d.folderId = ensureFolderPath(library, null, folder);
          d.updatedAt = today;
        },
      };
    }
    default:
      throw fail("unknownOperation", { op: String(op?.op) }, `unknown operation "${op?.op}"`);
  }
}

/**
 * Applies all operations or none: everything is checked first, then executed.
 * Errors carry `operation` (0-based index) in their params.
 */
export function applyChanges(library, operations, settings = library.settings, today = todayIso()) {
  const steps = operations.map((op, operation) => {
    try {
      return plan(library, op, settings, today);
    } catch (e) {
      if (e instanceof AppError) {
        e.params = { ...e.params, operation };
        e.message = `operation ${operation + 1}: ${e.message}`;
        throw e;
      }
      throw e;
    }
  });
  const counts = { progress: 0, content: 0, deleted: 0, decks: 0 };
  for (const s of steps) { s.run(); counts[s.kind]++; }
  return counts;
}
