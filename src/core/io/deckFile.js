import { BUNDLE_FORMAT, DECK_FORMAT, DECK_FORMAT_VERSION, isFormat } from "../app.js";
import { getCardType } from "../cardTypes/index.js";
import { parseStages } from "../cardTypes/decision.js";
import { AppError, cardError, describeError } from "../errors.js";
import { isIsoDate, today as todayIso } from "../dates.js";
import { resolveLanguage } from "../languages/index.js";
import { cardsOf, createCard, createDeck } from "../library.js";
import { MAX_PHASE, newProgress } from "../scheduler.js";
import { parseCsv, toCsv } from "./csv.js";
import { convertLegacyDeck, isLegacyDeckFile } from "./legacy.js";

const META_KEYS = new Set(["id", "type", "tags", "source", "suspended", "progress"]);

const CSV_COLUMNS = {
  term: ["term", "word", "wort", "schreibweise"],
  reading: ["reading", "pronunciation", "lautschrift", "aussprache"],
  explanation: ["explanation", "erklaerung", "erklärung", "note", "notiz"],
  translation: ["translation", "uebersetzung", "übersetzung", "meaning"],
  phase: ["phase"],
  due: ["due", "faellig", "fällig"],
};

function csvColumn(header) {
  const h = String(header).trim().toLowerCase();
  return Object.keys(CSV_COLUMNS).find((k) => CSV_COLUMNS[k].includes(h)) ?? null;
}

function csvToCards(text) {
  const rows = parseCsv(text);
  let header = rows.length && rows[0].filter(csvColumn).length >= 2 ? rows.shift().map(csvColumn) : null;
  return rows.map((r) => {
    if (!header) {
      if (r.length === 2) return { type: "vocab", term: r[0], translation: r[1] };
      if (r.length === 3) return { type: "vocab", term: r[0], reading: r[1], translation: r[2] };
      header = ["term", "reading", "explanation", "translation", "phase", "due"];
    }
    const o = { type: "vocab" };
    header.forEach((col, i) => { if (col && r[i] != null) o[col] = r[i]; });
    if (o.phase) o.progress = { phase: o.phase, due: o.due ?? "" };
    delete o.phase; delete o.due;
    return o;
  });
}

function parseProgress(raw) {
  if (!raw) return undefined;
  const phase = Math.min(MAX_PHASE, Math.max(1, Number.parseInt(raw.phase, 10) || 1));
  const due = isIsoDate(raw.due) ? raw.due : raw.due === null || (raw.due === "" && phase === MAX_PHASE) ? null : undefined;
  return { phase, due };
}

function parseDeckMeta(raw = {}) {
  const target = resolveLanguage(raw.language?.target ?? raw.target);
  const native = resolveLanguage(raw.language?.native ?? raw.native) ?? "de";
  const kind = raw.kind === "general" || !target ? "general" : "language";
  return {
    externalId: raw.id ? String(raw.id) : undefined,
    name: String(raw.name ?? "").trim(),
    kind,
    language: kind === "language" ? { target, native } : undefined,
    contentLanguage: resolveLanguage(raw.contentLanguage) ?? native,
    description: String(raw.description ?? ""),
    tags: Array.isArray(raw.tags) ? raw.tags.map(String) : [],
    source: raw.source && typeof raw.source === "object" ? raw.source : undefined,
    speech: typeof raw.speech === "boolean" ? raw.speech : undefined,
    stages: parseStages(raw.stages),
  };
}

/**
 * Parses a deck file (JSON in the current or legacy format, or CSV) without touching the library.
 * Returns { deck, cards, errors }, where invalid cards are reported, not thrown.
 */
export function parseDeckFile(text, filename = "") {
  return parseDeckData(null, text, filename);
}

/**
 * Parses any importable file. A bundle yields several decks: { bundle: true, name, decks: [...] };
 * everything else yields { bundle: false, decks: [oneParsedDeck] }.
 */
export function parseImportFile(text, filename = "") {
  const trimmed = text.trimStart();
  if (trimmed.startsWith("{")) {
    const data = JSON.parse(text);
    if (isFormat(data.format, "bundle")) {
      if (data.version > DECK_FORMAT_VERSION) throw new AppError("newerFormat", { version: data.version, supported: DECK_FORMAT_VERSION }, `format version ${data.version} is newer than supported`);
      return {
        bundle: true,
        name: String(data.name ?? "").trim(),
        decks: (data.decks ?? []).map((d) => ({ ...parseDeckData(d, null, ""), folder: d.folder ?? [] })),
      };
    }
    return { bundle: false, decks: [parseDeckData(data, null, filename)] };
  }
  return { bundle: false, decks: [parseDeckData(null, text, filename)] };
}

function parseDeckData(preParsed, text, filename) {
  let rawDeck = {}, rawCards;
  let format = "json";
  const trimmed = preParsed ? "{" : text.trimStart();
  if (!preParsed && (/\.(csv|tsv|txt)$/i.test(filename) || !(trimmed.startsWith("{") || trimmed.startsWith("[")))) {
    rawCards = csvToCards(text);
    format = "csv";
  } else {
    const data = preParsed ?? JSON.parse(text);
    if (Array.isArray(data)) rawCards = data;
    else if (isLegacyDeckFile(data)) ({ deck: rawDeck, cards: rawCards } = convertLegacyDeck(data)), (format = "legacy");
    else {
      if (data.format && !isFormat(data.format, "deck")) throw new AppError("unknownFormat", { format: data.format }, `unknown format "${data.format}"`);
      if (data.version > DECK_FORMAT_VERSION) throw new AppError("newerFormat", { version: data.version, supported: DECK_FORMAT_VERSION }, `format version ${data.version} is newer than supported`);
      rawDeck = data.deck ?? {};
      rawCards = data.cards ?? [];
    }
  }

  const cards = [], errors = [];
  (Array.isArray(rawCards) ? rawCards : []).forEach((raw, index) => {
    try {
      if (!raw || typeof raw !== "object") throw cardError("notObject");
      const type = raw.type ? String(raw.type) : raw.term ? "vocab" : "";
      const handler = getCardType(type);
      if (!handler) throw type ? cardError("unknownType", { type }) : cardError("missingType");
      const fields = Object.fromEntries(Object.entries(raw).filter(([k]) => !META_KEYS.has(k)));
      if (NEEDS_ID.has(type) && (raw.id == null || raw.id === "")) throw cardError("required", { type, field: "id" });
      cards.push({
        type,
        content: handler.fromImport(fields),
        externalId: raw.id != null && raw.id !== "" ? String(raw.id) : undefined,
        tags: Array.isArray(raw.tags) ? raw.tags.map(String) : [],
        source: raw.source && typeof raw.source === "object" ? raw.source : undefined,
        suspended: raw.suspended === true,
        progress: parseProgress(raw.progress),
      });
    } catch (e) {
      errors.push({ index, ...describeError(e) });
    }
  });
  const deck = parseDeckMeta(rawDeck);
  checkStages(deck.stages, cards, errors, rawCards);
  return { format, deck, cards, errors, warnings: playbookWarnings(cards) };
}

/** With stages defined in the deck, nodes must use one of them; such nodes move to the errors. */
function checkStages(stages, cards, errors, rawCards) {
  if (!stages.length) return;
  const known = new Set(stages.map((s) => s.id));
  for (let i = cards.length - 1; i >= 0; i--) {
    const c = cards[i];
    if (c.type !== "decision" || known.has(c.content.stage)) continue;
    const index = rawCards.findIndex((r) => r && String(r.id) === c.externalId);
    errors.push({ index, ...describeError(cardError("unknownStage", { stage: c.content.stage, stages: [...known].join(", ") })) });
    cards.splice(i, 1);
  }
  errors.sort((a, b) => a.index - b.index);
}

// Playbook nodes and scenarios point at each other by id, so they need one.
const NEEDS_ID = new Set(["decision", "scenario"]);

/**
 * References to node ids that are not in the file. Not an error: the node may already be in the deck
 * (cards added one by one), but worth showing when a whole playbook is imported.
 */
export function playbookWarnings(cards) {
  const ids = new Set(cards.map((c) => c.externalId).filter(Boolean));
  const out = [];
  for (const c of cards) {
    const refs = c.type === "decision" ? [c.content.parent, ...(c.content.next ?? [])]
      : c.type === "scenario" ? (c.content.steps ?? []).map((s) => s.node) : [];
    for (const ref of refs) if (ref && !ids.has(ref)) out.push({ id: c.externalId, ref });
  }
  return out;
}

const identity = (c) => c.externalId ? `id:${c.externalId}` : c.type === "vocab" ? `vocab:${c.content.term}\u0000${c.content.translation}` : null;

/**
 * Merges parsed cards into a deck. Cards with a known id (or identical vocab pair) are updated
 * in place and keep their learning progress; new ones are appended.
 */
export function importCards(library, deckId, parsedCards, today = todayIso()) {
  const existing = new Map();
  for (const c of cardsOf(library, deckId)) {
    const key = identity(c);
    if (key) existing.set(key, c);
  }
  let added = 0, updated = 0, unchanged = 0;
  for (const p of parsedCards) {
    const key = identity(p);
    const hit = key && existing.get(key);
    if (hit) {
      if (JSON.stringify(hit.content) === JSON.stringify(p.content) && hit.type === p.type) { unchanged++; continue; }
      Object.assign(hit, { type: p.type, content: p.content, tags: p.tags, updatedAt: today });
      if (p.source) hit.source = p.source;
      updated++;
      continue;
    }
    const progress = p.progress
      ? { ...newProgress(today), phase: p.progress.phase, due: p.progress.due === undefined ? today : p.progress.due }
      : undefined;
    const card = createCard(deckId, p.type, p.content, { externalId: p.externalId, tags: p.tags, source: p.source, progress }, today);
    card.suspended = p.suspended;
    library.cards.push(card);
    if (key) existing.set(key, card);
    added++;
  }
  return { added, updated, unchanged };
}

/** Finds the deck a file belongs to (by id, then name) or creates it. */
export function resolveImportDeck(library, meta, fallbackName, today = todayIso()) {
  const byId = meta.externalId && library.decks.find((d) => d.externalId === meta.externalId);
  const name = meta.name || fallbackName;
  const byName = library.decks.find((d) => d.name === name);
  const found = byId || byName;
  if (found) {
    if (meta.stages?.length) found.stages = meta.stages; // a re-imported playbook may add stages
    return { deck: found, created: false };
  }
  const deck = createDeck({ ...meta, name }, today);
  library.decks.push(deck);
  return { deck, created: true };
}

function deckData(library, deck, withProgress) {
  const cards = cardsOf(library, deck.id);
  return {
    format: DECK_FORMAT,
    version: DECK_FORMAT_VERSION,
    deck: Object.fromEntries(Object.entries({
      id: deck.externalId ?? deck.id,
      name: deck.name,
      kind: deck.kind,
      language: deck.language ?? undefined,
      contentLanguage: deck.kind === "general" ? deck.contentLanguage : undefined,
      description: deck.description || undefined,
      tags: deck.tags?.length ? deck.tags : undefined,
      speech: deck.speech,
      stages: deck.stages?.length ? deck.stages : undefined,
      source: deck.source,
    }).filter(([, v]) => v !== undefined)),
    cards: cards.map((c) => ({
      id: c.externalId ?? c.id,
      type: c.type,
      ...getCardType(c.type).toExport(c.content),
      ...(c.tags?.length ? { tags: c.tags } : {}),
      ...(c.source ? { source: c.source } : {}),
      ...(c.suspended ? { suspended: true } : {}),
      ...(withProgress ? { progress: { phase: c.progress.phase, due: c.progress.due } } : {}),
    })),
  };
}

export function exportDeck(library, deck, { withProgress = true } = {}) {
  const cards = cardsOf(library, deck.id);
  const data = deckData(library, deck, withProgress);
  const vocab = cards.filter((c) => c.type === "vocab");
  const csv = toCsv([
    ["term", "reading", "explanation", "translation", ...(withProgress ? ["phase", "due"] : [])],
    ...vocab.map((c) => [c.content.term, c.content.reading, c.content.explanation, c.content.translation,
      ...(withProgress ? [c.progress.phase, c.progress.due ?? ""] : [])]),
  ]);
  return { json: JSON.stringify(data, null, 2) + "\n", csv, csvCount: vocab.length, total: cards.length };
}


/** Exports several decks (e.g. a folder) into one file; `folder` keeps the relative folder path. */
export function exportBundle(library, name, decks, { withProgress = true, folderPathOf = () => [] } = {}) {
  return JSON.stringify({
    format: BUNDLE_FORMAT,
    version: DECK_FORMAT_VERSION,
    name,
    decks: decks.map((d) => ({ ...deckData(library, d, withProgress), folder: folderPathOf(d) })),
  }, null, 2) + "\n";
}
