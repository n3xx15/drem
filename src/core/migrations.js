import { SCHEMA_VERSION } from "./app.js";
import { AppError } from "./errors.js";
import { getCardType } from "./cardTypes/index.js";
import { isIsoDate, today as todayIso } from "./dates.js";
import { resolveLanguage } from "./languages/index.js";
import { createCard, emptyLibrary } from "./library.js";
import { withDefaults } from "./settings.js";

export function schemaVersionOf(raw) {
  if (!raw || typeof raw !== "object") return 0;
  return raw.schemaVersion ?? raw.version ?? 0;
}

function legacyProgress(item, today) {
  return {
    phase: Math.min(6, Math.max(1, Number.parseInt(item.phase, 10) || 1)),
    due: item.due === null ? null : isIsoDate(item.due) ? item.due : today,
    correct: item.right ?? 0,
    wrong: item.wrong ?? 0,
    lastReviewed: item.last ?? null,
  };
}

function safeContent(type, raw) {
  try {
    return getCardType(type).fromImport(raw);
  } catch {
    return null;
  }
}

/** Data of the former "Vokabeltrainer" 2.x (German field names, rules stored separately). */
function fromV2(raw, today = todayIso()) {
  const lib = emptyLibrary();
  const s = raw.settings ?? {};
  lib.settings = withDefaults({
    intervals: s.intervals,
    wrongAnswer: s.wrongTo === "prev" ? "stepBack" : "reset",
    repeatWrongInSession: s.repeatWrong ?? true,
    sessionLimit: s.sessionLimit ?? 0,
    choiceUntilPhase: s.mcUntilPhase ?? 2,
    choiceDirection: { toWord: "toTarget", toTrans: "toNative" }[s.mcDirection] ?? "mixed",
    writeDirection: s.typeDirection === "mixed" ? "mixed" : "toTarget",
    matching: { ignoreCase: s.ignoreCase ?? true, ignoreMarks: s.ignoreAccents ?? true },
    keyboard: { physicalMapping: s.physicalKeyboard ?? true },
    theme: s.theme ?? "system",
  });

  for (const d of raw.decks ?? []) {
    const target = resolveLanguage(d.language);
    const native = resolveLanguage(d.translationLanguage) ?? "de";
    lib.decks.push({
      id: d.id, name: d.name,
      kind: target ? "language" : "general",
      language: target ? { target, native } : null,
      contentLanguage: native,
      description: "", tags: [],
      createdAt: d.created ?? today, updatedAt: today,
    });
  }

  for (const c of raw.cards ?? []) {
    const content = safeContent("vocab", { term: c.word, reading: c.pron, explanation: c.expl, translation: c.trans });
    if (!content) continue;
    const card = createCard(c.deckId, "vocab", content, { progress: legacyProgress(c, today) }, c.created ?? today);
    card.id = c.id;
    lib.cards.push(card);
  }

  for (const r of raw.rules ?? []) {
    const content = safeContent("concept", {
      title: r.titel, topic: r.thema, statement: r.regel, explanation: r.erklaerung, caution: r.achtung,
      examples: (r.beispiele ?? []).map((b) => ({ text: b.ru, reading: b.lautschrift, translation: b.de })),
      exercises: (r.uebungen ?? []).map((u) => ({ type: "choice", question: u.frage, options: u.optionen, answer: u.antwort })),
    });
    if (!content) continue;
    const card = createCard(r.deckId, "concept", content, { externalId: r.rid || undefined, progress: legacyProgress(r, today) }, r.created ?? today);
    card.id = r.id;
    lib.cards.push(card);
  }
  return lib;
}

/** Schema 4: the copy exercise became a configurable spelling practice. */
function fromV3(data) {
  const settings = { ...(data.settings ?? {}) };
  if ("copyInChoicePhases" in settings) {
    settings.spelling = { ...(settings.spelling ?? {}), when: settings.copyInChoicePhases ? "newAndWrong" : "never" };
    delete settings.copyInChoicePhases;
  }
  return { ...data, settings, schemaVersion: 4 };
}

// Each step turns version N into N+1. Unknown fields are carried along untouched.
const STEPS = {
  2: (raw) => fromV2(raw),
  3: (data) => fromV3(data),
};

/**
 * Brings stored data to the current schema. Returns { library, from }.
 * Throws for data written by a newer app version so it is never silently downgraded.
 */
export function migrate(raw) {
  const from = schemaVersionOf(raw);
  if (from > SCHEMA_VERSION) throw new AppError("newerSchema", { version: from }, `data has schema ${from}, newer than supported ${SCHEMA_VERSION}`);
  if (from === 0) return { library: emptyLibrary(), from };
  let data = raw;
  for (let v = from; v < SCHEMA_VERSION; v++) {
    const step = STEPS[v];
    if (!step) throw new AppError("noMigration", { version: v }, `no migration from schema ${v}`);
    data = step(data);
  }
  data.schemaVersion = SCHEMA_VERSION;
  data.settings = withDefaults(data.settings);
  data.folders ??= [];
  data.decks ??= [];
  data.cards ??= [];
  for (const d of data.decks) d.folderId ??= null;
  return { library: data, from };
}
