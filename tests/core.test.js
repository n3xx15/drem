import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { applyResult, newProgress } from "../src/core/scheduler.js";
import { DEFAULT_SETTINGS, withDefaults } from "../src/core/settings.js";
import { compareCopy, matchesAnswer } from "../src/core/text.js";
import { charToCode, codeToChar, identifyHostLayout } from "../src/core/languages/keyboards.js";
import { resolveLanguage } from "../src/core/languages/index.js";
import { emptyLibrary, createDeck } from "../src/core/library.js";
import { exportDeck, importCards, parseDeckFile, resolveImportDeck } from "../src/core/io/deckFile.js";
import { buildExercise, checkResponse, needsSpelling } from "../src/core/study/session.js";
import { migrate } from "../src/core/migrations.js";
import { decodeText } from "../src/core/io/encoding.js";

const settings = withDefaults({});
const matching = settings.matching;
const fixture = (name) => readFileSync(new URL(`../examples/${name}`, import.meta.url), "utf8");

function libraryWith(file) {
  const lib = emptyLibrary();
  const parsed = parseDeckFile(fixture(file), file);
  const { deck } = resolveImportDeck(lib, parsed.deck, file);
  importCards(lib, deck.id, parsed.cards);
  return { lib, deck, parsed };
}

test("phases advance with the configured intervals and reset on errors", () => {
  let p = newProgress("2026-01-01");
  const steps = [[true, 2, "2026-01-02"], [true, 3, "2026-01-04"], [true, 4, "2026-01-10"], [false, 1, "2026-01-01"],
    [true, 2, "2026-01-02"], [true, 3, "2026-01-04"], [true, 4, "2026-01-10"], [true, 5, "2026-01-30"], [true, 6, null]];
  for (const [ok, phase, due] of steps) {
    p = applyResult(p, ok, settings, "2026-01-01");
    assert.equal(p.phase, phase);
    assert.equal(p.due, due);
  }
  const stepBack = withDefaults({ wrongAnswer: "stepBack" });
  assert.equal(applyResult({ ...p, phase: 4 }, false, stepBack, "2026-01-01").phase, 3);
});

test("settings keep unknown keys from newer versions", () => {
  const s = withDefaults({ futureOption: 1, keyboard: { host: "de-qwertz" } });
  assert.equal(s.futureOption, 1);
  assert.equal(s.keyboard.physicalMapping, DEFAULT_SETTINGS.keyboard.physicalMapping);
});

test("answer matching follows language rules", () => {
  assert.ok(matchesAnswer("вода", "вода́", "ru", matching));
  assert.ok(matchesAnswer("еще", "ещё", "ru", matching));
  assert.ok(!matchesAnswer("иа", "йа", "ru", matching));
  assert.ok(matchesAnswer("reden", "sprechen; reden", "de", matching));
  assert.ok(matchesAnswer("Hund", "(der) Hund", "de", matching));
  assert.ok(!matchesAnswer("cafe", "café", "fr", matching), "French accents are spelling, not stress marks");
});

test("copy comparison reports each wrong character", () => {
  const r = compareCopy("вад", "вода́", "ru", matching);
  assert.deepEqual(r.status, ["ok", "wrong", "ok"]);
  assert.equal(r.firstError, 1);
  assert.ok(compareCopy("вода", "вода́", "ru", matching).complete);
  assert.equal(compareCopy("во", "вода́", "ru", matching).nextChar, "д");
});

test("keyboard layouts map physical keys", () => {
  const ru = codeToChar("ru-gost");
  assert.equal(["KeyD", "KeyJ", "KeyL", "KeyF"].map((k) => ru[k]).join(""), "вода");
  assert.equal(charToCode("ru-gost")["й"], "KeyQ");
  assert.equal(codeToChar("de-qwertz").KeyY, "z");
  assert.equal(identifyHostLayout(codeToChar("de-qwertz")), "de-qwertz");
  assert.equal(identifyHostLayout(codeToChar("fr-azerty")), "fr-azerty");
});

test("languages resolve from codes and names", () => {
  assert.equal(resolveLanguage("Russisch"), "ru");
  assert.equal(resolveLanguage("russian"), "ru");
  assert.equal(resolveLanguage("Русский"), "ru");
  assert.equal(resolveLanguage("Klingonisch"), null);
});

test("deck files validate cards and report errors instead of failing", () => {
  const text = JSON.stringify({
    format: "drem.deck", version: 1,
    deck: { id: "t", name: "T", kind: "general", contentLanguage: "de" },
    cards: [
      { id: "1", type: "choice", question: "Q?", options: ["a", "b"], answer: "a" },
      { id: "2", type: "choice", question: "Q?", options: ["a", "b"], answer: "c" },
      { id: "3", type: "cloze", text: "no gap" },
      { id: "4", type: "unknown" },
    ],
  });
  const p = parseDeckFile(text, "t.json");
  assert.equal(p.cards.length, 1);
  assert.deepEqual(p.errors.map((e) => e.index), [1, 2, 3]);
  assert.deepEqual(p.errors.map((e) => e.code), ["answerNotOption", "clozeGap", "unknownType"]);
});

test("re-import updates content but keeps progress", () => {
  const { lib, deck, parsed } = libraryWith("russian-grammar.drem.json");
  const card = lib.cards.find((c) => c.externalId === "R01");
  card.progress.phase = 4;
  const again = importCards(lib, deck.id, parsed.cards.map((c) => c.externalId === "R01" ? { ...c, content: { ...c.content, title: "Neu" } } : c));
  assert.equal(again.added, 0);
  assert.equal(again.updated, 1);
  assert.equal(card.content.title, "Neu");
  assert.equal(card.progress.phase, 4);
});

test("export and import round-trip", () => {
  const { lib, deck } = libraryWith("russian-basics.drem.json");
  lib.cards[0].progress = { ...lib.cards[0].progress, phase: 3, due: "2030-01-01" };
  const out = exportDeck(lib, deck);
  const back = parseDeckFile(out.json, "x.json");
  assert.equal(back.errors.length, 0);
  assert.equal(back.cards.length, lib.cards.length);
  assert.deepEqual(back.cards[0].progress, { phase: 3, due: "2030-01-01" });
  assert.equal(back.deck.language.target, "ru");
  const csv = parseDeckFile(out.csv, "x.csv");
  assert.equal(csv.cards.length, out.csvCount);
});

test("vocabulary uses choice with spelling early and writing later; distractors share the language pair", () => {
  const { lib } = libraryWith("russian-basics.drem.json");
  const other = createDeck({ name: "ES", kind: "language", language: { target: "es", native: "de" } });
  lib.decks.push(other);
  const parsed = parseDeckFile(JSON.stringify([{ type: "vocab", term: "gato", translation: "Katze" }, { type: "vocab", term: "casa", translation: "Hausi" }]), "e.json");
  importCards(lib, other.id, parsed.cards);
  const card = lib.cards.find((c) => c.content.term === "кот");
  for (let i = 0; i < 30; i++) {
    const ex = buildExercise(lib, card);
    assert.equal(ex.mode, "choice");
    assert.equal(ex.spelling.text, "кот");
    assert.ok(!ex.options.some((o) => ["gato", "casa", "Katze", "Hausi"].includes(o)));
    assert.ok(checkResponse(ex, ex.correct, settings));
  }
  card.progress.phase = 3;
  const ex = buildExercise(lib, card);
  assert.equal(ex.mode, "write");
  assert.ok(ex.keyboard);
  assert.ok(checkResponse(ex, "кот", settings));
});

test("concepts show an intro first and switch to writing for target-script answers later", () => {
  const { lib } = libraryWith("russian-grammar.drem.json");
  const card = lib.cards.find((c) => c.externalId === "R05");
  assert.ok(buildExercise(lib, card).intro);
  card.progress = { ...card.progress, phase: 4, correct: 2 };
  const ex = buildExercise(lib, card);
  assert.equal(ex.intro, false);
  assert.equal(ex.mode, "write");
});

test("general multiple-choice decks support several correct answers", () => {
  const { lib } = libraryWith("cybersecurity-basics.drem.json");
  const multi = lib.cards.find((c) => Array.isArray(c.content.answer));
  const ex = buildExercise(lib, multi);
  assert.ok(ex.multi);
  assert.ok(checkResponse(ex, ex.correct, settings));
  assert.ok(!checkResponse(ex, ex.correct.slice(1), settings));
});

test("legacy German files and app data migrate", () => {
  const legacy = parseDeckFile(JSON.stringify({
    kartei: "Alt", sprache: "Russisch", uebersetzungssprache: "Deutsch",
    vokabeln: [{ wort: "дом", lautschrift: "dom", erklaerung: "m.", uebersetzung: "Haus", phase: 3, faellig: "2030-01-01" }],
    regeln: [{ id: "R1", titel: "T", regel: "S", uebungen: [{ frage: "F?", optionen: ["a", "b"], antwort: "a" }] }],
  }), "alt.json");
  assert.equal(legacy.format, "legacy");
  assert.equal(legacy.errors.length, 0);
  assert.equal(legacy.cards[0].content.term, "дом");
  assert.equal(legacy.cards[1].content.exercises[0].answer, "a");

  const { library, from } = migrate({
    version: 2, settings: { mcUntilPhase: 3, wrongTo: "prev" },
    decks: [{ id: "d1", name: "Alt", language: "Russisch", translationLanguage: "Deutsch" }],
    cards: [{ id: "c1", deckId: "d1", word: "дом", trans: "Haus", phase: 4, due: "2030-01-01", right: 3, wrong: 1 }],
    rules: [{ id: "r1", deckId: "d1", rid: "R1", titel: "T", regel: "S", uebungen: [], phase: 2, due: "2030-01-01" }],
  });
  assert.equal(from, 2);
  assert.equal(library.schemaVersion, 4);
  assert.equal(library.settings.choiceUntilPhase, 3);
  assert.equal(library.settings.wrongAnswer, "stepBack");
  assert.deepEqual(library.decks[0].language, { target: "ru", native: "de" });
  assert.equal(library.cards.find((c) => c.id === "c1").progress.phase, 4);
  assert.equal(library.cards.find((c) => c.id === "r1").type, "concept");
  assert.throws(() => migrate({ schemaVersion: 99 }), (e) => e.code === "newerSchema" && e.params.version === 99);
});

test("legacy Windows-1251 files decode", () => {
  assert.equal(decodeText(new Uint8Array([0xea, 0xee, 0xf2, 0x3b, 0x4b])), "кот;K");
  assert.equal(decodeText(new TextEncoder().encode("﻿Übung")), "Übung");
});

test("folders nest, move without cycles, and bundles round-trip", async () => {
  const { createFolder, moveFolder, moveDeck, deckIdsUnder, removeFolder, folderPath } = await import("../src/core/library.js");
  const { exportBundle, parseImportFile } = await import("../src/core/io/deckFile.js");
  const { lib, deck } = libraryWith("russian-basics.drem.json");
  const a = createFolder(lib, "Sprachen");
  const b = createFolder(lib, "Russisch", a.id);
  moveDeck(lib, deck.id, b.id);
  assert.deepEqual(deckIdsUnder(lib, a.id), [deck.id]);
  assert.deepEqual(folderPath(lib, b.id).map((f) => f.name), ["Sprachen", "Russisch"]);
  assert.equal(moveFolder(lib, a.id, b.id), false, "no cycles");
  const json = exportBundle(lib, "Sprachen", [deck], { withProgress: false, folderPathOf: () => ["Russisch"] });
  const parsed = parseImportFile(json, "b.json");
  assert.ok(parsed.bundle);
  assert.equal(parsed.decks[0].cards.length, lib.cards.length);
  assert.deepEqual(parsed.decks[0].folder, ["Russisch"]);
  assert.equal(parsed.decks[0].cards[0].progress, undefined);
  removeFolder(lib, b.id);
  assert.equal(lib.decks[0].folderId, a.id);
});

test("spelling practice follows the configured rule and skips short words", () => {
  const ex = { spelling: { text: "соба́ка", lang: "ru" } };
  const cases = { always: [true, true, true], newAndWrong: [true, true, false], wrong: [false, true, false], new: [true, false, false], never: [false, false, false] };
  for (const [when, [newCorrect, oldWrong, oldCorrect]] of Object.entries(cases)) {
    const s = withDefaults({ spelling: { when } });
    assert.equal(needsSpelling(ex, { correct: true, isNew: true }, s), newCorrect, `${when}: new + correct`);
    assert.equal(needsSpelling(ex, { correct: false, isNew: false }, s), oldWrong, `${when}: known + wrong`);
    assert.equal(needsSpelling(ex, { correct: true, isNew: false }, s), oldCorrect, `${when}: known + correct`);
  }
  assert.equal(needsSpelling({ spelling: { text: "кот", lang: "ru" } }, { correct: false, isNew: true }, settings), false, "3 letters are skipped");
  assert.equal(needsSpelling({}, { correct: false, isNew: true }, settings), false);
});

test("the first writing phase offers letters or a hint, later phases do not", () => {
  const { lib } = libraryWith("russian-basics.drem.json");
  const card = lib.cards.find((c) => c.content.term === "соба́ка");
  card.progress.phase = 3;
  const seen = new Set();
  for (let i = 0; i < 40; i++) {
    const ex = buildExercise(lib, card);
    assert.equal(ex.mode, "write");
    seen.add(ex.scaffold.kind);
    if (ex.scaffold.kind === "letters") assert.deepEqual([...ex.scaffold.tiles].sort(), [..."собака"].sort(), "tiles without stress marks");
    else assert.equal(ex.scaffold.pattern.join(""), "с_____");
  }
  assert.deepEqual([...seen].sort(), ["hint", "letters"]);
  lib.settings.scaffold = "letters";
  assert.equal(buildExercise(lib, card).scaffold.kind, "letters");
  card.progress.phase = 4;
  assert.equal(buildExercise(lib, card).scaffold, undefined);
  card.progress.phase = 3;
  lib.settings.scaffold = "off";
  assert.equal(buildExercise(lib, card).scaffold, undefined);
});

test("schema 3 settings migrate to the spelling practice", () => {
  const base = { schemaVersion: 3, folders: [], decks: [], cards: [], futureField: 1 };
  const on = migrate({ ...base, settings: { copyInChoicePhases: true } }).library;
  const off = migrate({ ...base, settings: { copyInChoicePhases: false, theme: "dark" } }).library;
  assert.equal(on.schemaVersion, 4);
  assert.equal(on.settings.spelling.when, "newAndWrong");
  assert.equal(off.settings.spelling.when, "never");
  assert.equal(off.settings.theme, "dark");
  assert.equal("copyInChoicePhases" in off.settings, false);
  assert.equal(on.futureField, 1, "unknown fields survive");
});

test("change files apply all operations or none", async () => {
  const { applyChanges, readChanges } = await import("../src/core/io/changes.js");
  const { createDeck, createCard, emptyLibrary } = await import("../src/core/library.js");
  const lib = emptyLibrary();
  const deck = createDeck({ name: "Ru", kind: "language", language: { target: "ru", native: "de" } });
  lib.decks.push(deck);
  const a = createCard(deck.id, "vocab", { term: "вода", translation: "Wasser" }, {}, "2026-12-07");
  const b = createCard(deck.id, "vocab", { term: "хлеб", translation: "Brot" }, {}, "2026-12-07");
  lib.cards.push(a, b);
  b.progress = { ...b.progress, phase: 4, correct: 5, wrong: 2 };

  assert.throws(() => applyChanges(lib, [{ op: "setProgress", card: a.id, phase: 3 }, { op: "deleteCard", card: "missing" }], lib.settings, "2026-12-07"),
    (e) => e.code === "cardNotFound" && e.params.operation === 1);
  assert.equal(a.progress.phase, 1);

  const counts = applyChanges(lib, readChanges({ format: "drem.changes", version: 1, operations: [
    { op: "setProgress", card: a.id, phase: 3 },
    { op: "setProgress", card: b.id, reset: true },
    { op: "updateCard", card: a.id, fields: { explanation: "f." } },
    { op: "updateDeck", deck: deck.id, name: "Russisch", folder: ["Sprachen", "Russisch"] },
  ] }), lib.settings, "2026-12-07");
  assert.deepEqual(counts, { progress: 2, content: 1, deleted: 0, decks: 1 });
  assert.deepEqual([a.progress.phase, a.progress.due], [3, "2026-12-10"]);
  assert.equal(a.content.term, "вода");
  assert.equal(a.content.explanation, "f.");
  assert.deepEqual([b.progress.phase, b.progress.correct], [1, 0]);
  assert.equal(lib.folders.length, 2);
  assert.equal(deck.name, "Russisch");

  applyChanges(lib, [{ op: "setProgress", card: a.id, phase: 6, due: null }, { op: "deleteCard", card: b.id }], lib.settings, "2026-12-07");
  assert.equal(a.progress.due, null);
  assert.equal(lib.cards.length, 1);
  assert.throws(() => applyChanges(lib, [{ op: "setProgress", card: a.id, phase: 2, due: null }]), (e) => e.code === "invalidDue");
  assert.throws(() => applyChanges(lib, [{ op: "updateCard", card: a.id, fields: { translation: "" } }]), (e) => e.code === "required");
  assert.throws(() => readChanges({ format: "drem.changes", version: 1, operations: [] }), (e) => e.code === "noOperations");
});

test("speech: target language only, stress marks removed, cloze read as full sentence", async () => {
  const { speakable, speechFor } = await import("../src/core/speech.js");
  const { buildExercise } = await import("../src/core/study/session.js");
  const { createDeck, createCard, emptyLibrary } = await import("../src/core/library.js");
  assert.equal(speakable("вода́; вода́ми", "ru"), "вода, водами");
  assert.equal(speakable("él está", "es"), "él está");
  assert.equal(speakable("Я {{рад}} тебя́ ви́деть.", "ru"), "Я рад тебя видеть.");
  const langCtx = { isLanguageDeck: true, langs: { target: "ru", native: "de", content: "de" } };
  assert.equal(speechFor("Wasser", "de", langCtx), undefined);
  assert.deepEqual(speechFor("вода", "ru", langCtx), { text: "вода", lang: "ru" });
  assert.deepEqual(speechFor("Port 443", "de", { isLanguageDeck: false, langs: { target: "en", native: "en", content: "en" } }), { text: "Port 443", lang: "en" });

  const lib = emptyLibrary();
  const deck = createDeck({ name: "Ru", kind: "language", language: { target: "ru", native: "de" } });
  lib.decks.push(deck);
  const vocab = createCard(deck.id, "vocab", { term: "вода́", translation: "Wasser" }, {}, "2026-12-08");
  const cloze = createCard(deck.id, "cloze", { text: "Я {{рад}} тебя́ ви́деть.", translation: "Ich freue mich." }, {}, "2026-12-08");
  lib.cards.push(vocab, cloze);
  assert.deepEqual(buildExercise(lib, vocab, { rng: () => 0.1 }).speech, { text: "вода́", lang: "ru" });
  assert.deepEqual(buildExercise(lib, cloze, { rng: () => 0.1 }).speech, { text: "Я рад тебя́ ви́деть.", lang: "ru" });
});

test("speech per deck: general decks stay silent unless switched on", async () => {
  const { deckSpeaks, deckSpeechLang } = await import("../src/core/speech.js");
  const { createCard } = await import("../src/core/library.js");
  const { applyChanges } = await import("../src/core/io/changes.js");
  const lib = emptyLibrary();
  const sec = createDeck({ name: "Security", kind: "general", contentLanguage: "de" });
  const ru = createDeck({ name: "Ru", kind: "language", language: { target: "ru", native: "de" }, speech: false });
  lib.decks.push(sec, ru);
  const q = createCard(sec.id, "choice", { question: "Port für HTTPS?", options: ["443", "80"], answer: "443" }, {}, "2026-12-12");
  const w = createCard(ru.id, "vocab", { term: "вода", translation: "Wasser" }, {}, "2026-12-12");
  lib.cards.push(q, w);

  assert.equal(deckSpeaks(sec), false);
  assert.equal(deckSpeechLang(sec), null);
  assert.equal(buildExercise(lib, q, { rng: () => 0.1 }).speech, undefined);
  assert.equal(buildExercise(lib, w, { rng: () => 0.1 }).speech, undefined, "language deck switched off");

  sec.speech = true;
  assert.deepEqual(buildExercise(lib, q, { rng: () => 0.1 }).speech?.lang, "de");

  const exported = JSON.parse(exportDeck(lib, ru, { withProgress: false }).json);
  assert.equal(exported.deck.speech, false);
  assert.equal(parseDeckFile(JSON.stringify(exported), "ru.json").deck.speech, false);

  applyChanges(lib, [{ op: "updateDeck", deck: ru.id, speech: true }], lib.settings, "2026-12-12");
  assert.equal(deckSpeaks(ru), true);
});

test("playbook: decision nodes and scenarios", async () => {
  const fs = await import("node:fs");
  const { applyResult } = await import("../src/core/scheduler.js");
  const { dueCards, checkResponse } = await import("../src/core/study/session.js");
  const parsed = parseDeckFile(fs.readFileSync(new URL("../examples/offsec-playbook.drem.json", import.meta.url), "utf8"), "p.json");
  assert.deepEqual(parsed.errors, []);
  assert.deepEqual(parsed.warnings, []);
  const lib = emptyLibrary();
  const load = (day) => importCards(lib, resolveImportDeck(lib, parsed.deck, "P", day).deck.id, parsed.cards, day);
  load("2026-12-14");
  assert.deepEqual(lib.decks[0].stages.map((s) => s.id).slice(0, 2), ["recon", "enumeration"]);
  const node = (id) => lib.cards.find((c) => c.externalId === id);
  const rng = () => 0.3;

  // Recognition stage: the decision among decisions of the same phase first.
  const smb = node("enum-smb-anon");
  const l1 = buildExercise(lib, smb, { rng });
  assert.equal(l1.mode, "choice");
  assert.ok(l1.options.includes(smb.content.decision));
  assert.equal(l1.prompt.text, smb.content.state);
  assert.equal(l1.prompt.title, undefined, "the title would give the move away");

  // Producing stage: strict typed answer with synonyms, quotes and dashes normalised.
  smb.progress.phase = 3;
  const l2 = buildExercise(lib, smb, { rng });
  assert.equal(l2.mode, "write");
  assert.equal(l2.strict, true);
  for (const given of ["„Null–Session“", "anonymous login", " null session "]) assert.equal(checkResponse(l2, given, lib.settings), true, given);
  assert.equal(checkResponse(l2, "null sesion", lib.settings), false, "no fuzzy matching");

  const order = node("privesc-linux-order");
  order.progress.phase = 3;
  const ex = buildExercise(lib, order, { rng });
  assert.equal(ex.mode, "order");
  assert.notDeepEqual(ex.items, ex.answer);
  const right = ex.answer.map((a) => ex.items.indexOf(a));
  assert.equal(checkResponse(ex, right, lib.settings), true);
  assert.equal(checkResponse(ex, [...right].reverse(), lib.settings), false);

  const loot = node("enum-smb-loot");
  loot.progress.phase = 4;
  const multi = buildExercise(lib, loot, { rng });
  assert.equal(multi.multi, true);
  assert.equal(checkResponse(multi, multi.correct, lib.settings), true);
  assert.equal(checkResponse(multi, multi.correct.slice(1), lib.settings), false);

  // Scenario: locked until every node reached phase 3, then a blind chain.
  const scn = node("scn-linux-smb-01");
  const due = () => dueCards(lib, null, { today: "2026-12-14" }).map((c) => c.externalId);
  assert.ok(!due().includes("scn-linux-smb-01"));
  node("recon-portscan").progress.phase = 3;
  assert.ok(due().includes("scn-linux-smb-01"));
  const chain = buildExercise(lib, scn, { rng });
  assert.equal(chain.mode, "chain");
  assert.equal(chain.steps.length, 3);
  assert.equal(chain.steps[0].exercise.prompt.text, scn.content.entry);
  assert.equal(chain.steps[1].exercise.prompt.text, scn.content.steps[0].outcome);
  assert.equal(chain.steps[1].exercise.prompt.blind, true);
  assert.ok(chain.steps.every((s) => s.exercise.mode !== "choice" || s.exercise.multi), "no recognition inside a chain");

  // Export round trip: same content, stages kept.
  const round = parseDeckFile(exportDeck(lib, lib.decks[0], { withProgress: false }).json, "r.json");
  assert.deepEqual(round.errors, []);
  assert.deepEqual(round.deck.stages, lib.decks[0].stages);
  assert.deepEqual(round.cards.map((c) => c.content), lib.cards.map((c) => c.content));

  // Re-import keeps progress; bad nodes are reported.
  load("2026-12-15");
  assert.equal(node("enum-smb-anon").progress.phase, 3);
  const bad = parseDeckFile(JSON.stringify({ cards: [
    { type: "decision", phase: "recon", title: "x", state: "s", decision: "d", answer: { type: "token", canonical: "a" } },
    { type: "decision", id: "a", stage: "hacking", title: "x", state: "s", decision: "d", answer: { type: "token", canonical: "a" } },
    { type: "decision", id: "b", phase: "recon", title: "x", state: "s", decision: "d", answer: { type: "ordering", items: ["1", "2"], correct: [0, 0] } },
    { type: "scenario", id: "s", name: "S", entry_state: "e", steps: [{ node: "missing" }] },
  ], deck: { stages: ["recon", "triage"] } }), "x.json");
  assert.deepEqual(bad.errors.map((e) => e.code), ["required", "unknownStage", "orderingCorrect"]);
  const free = parseDeckFile(JSON.stringify({ cards: [{ type: "decision", id: "t1", stage: "triage", title: "Triage", state: "Patient kommt", decision: "Vitalzeichen", answer: { type: "token", canonical: "ABCDE" } }] }), "y.json");
  assert.deepEqual(free.errors, [], "without deck stages any stage id is fine (domain-neutral)");
  assert.deepEqual(bad.warnings, [{ id: "s", ref: "missing" }]);
  void applyResult;
});

test("formats: matching, word bank, assembly, buckets, lines, odd one out, branching", async () => {
  const fs = await import("node:fs");
  const { checkResponse } = await import("../src/core/study/session.js");
  const { pickFormat } = await import("../src/core/cardTypes/formats.js");
  const parsed = parseDeckFile(fs.readFileSync(new URL("../examples/network-drills.drem.json", import.meta.url), "utf8"), "d.json");
  assert.deepEqual(parsed.errors, []);
  const lib = emptyLibrary();
  importCards(lib, resolveImportDeck(lib, parsed.deck, "D", "2026-12-15").deck.id, parsed.cards, "2026-12-15");
  const card = (id) => lib.cards.find((c) => c.externalId === id);
  const at = (id, phase) => { const c = card(id); c.progress.phase = phase; return buildExercise(lib, c, { rng: () => 0.42 }); };
  const ok = (ex, r) => checkResponse(ex, r, lib.settings);

  // Several formats per card: explicit phases win, then the tier of the phase.
  assert.equal(at("ports-services", 1).format, "single");
  const match = at("ports-services", 3);
  assert.equal(match.mode, "match");
  assert.equal(match.right.length, 5, "extra right-hand entries act as distractors");
  assert.equal(ok(match, match.answer), true);
  assert.equal(ok(match, [...match.answer].reverse()), false);

  const bank = at("nmap-full", 3);
  assert.equal(bank.mode, "slots");
  assert.equal(ok(bank, [bank.bank.indexOf("-p-"), bank.bank.indexOf("-sV")]), true);
  assert.equal(ok(bank, [bank.bank.indexOf("-sV"), bank.bank.indexOf("-p-")]), false);
  const asm = at("nmap-full", 5);
  assert.equal(asm.mode, "order");
  assert.equal(asm.free, true);
  assert.equal(ok(asm, ["nmap", "-p-", "-sV", "<IP>"].map((x) => asm.items.indexOf(x))), true);
  assert.equal(ok(asm, ["nmap", "-sV", "<IP>"].map((x) => asm.items.indexOf(x))), false);

  const buckets = at("recon-passive-active", 3);
  assert.equal(ok(buckets, buckets.items.map((it) => (/whois|crt/.test(it) ? 0 : 1))), true);
  assert.equal(ok(buckets, buckets.items.map(() => 0)), false);

  const lines = at("nmap-open", 5);
  assert.equal(lines.mode, "lines");
  assert.equal(ok(lines, [3, 2]), true);
  assert.equal(ok(lines, [2]), false);

  const odd = at("privesc-odd", 1);
  assert.equal(odd.format, "oddOneOut");
  assert.equal(ok(odd, odd.correct), true);

  // Branching scenarios are self-contained, so always due; the chain follows the right path.
  const chain = at("scn-branch-smb", 1);
  assert.equal(chain.mode, "chain");
  assert.equal(chain.steps.length, 3);
  const step = chain.steps[1].exercise;
  assert.equal(step.outcomes.length, step.options.length);
  assert.match(step.prompt.text, /445/, "previous outcome is the next situation");
  assert.equal(step.outcomes[step.correct[0]], "Freigabe „backups“ ist ohne Anmeldung lesbar.");

  // Round trip keeps every format.
  const round = parseDeckFile(exportDeck(lib, lib.decks[0], { withProgress: false }).json, "r.json");
  assert.deepEqual(round.errors, []);
  assert.deepEqual(round.cards.map((c) => c.content), lib.cards.map((c) => c.content));

  // Validation messages name the problem.
  const bad = parseDeckFile(JSON.stringify({ cards: [
    { type: "drill", question: "q", answer: { type: "matching", left: ["a", "b"], right: ["x"], pairs: [[0, 0]] } },
    { type: "drill", question: "q", answer: { type: "wordbank", text: "x {{1}}", bank: ["a", "b"], gaps: { 1: ["c"] } } },
    { type: "drill", question: "q", answer: { type: "selectLines", artifact: "a\nb", correct_lines: [3] } },
    { type: "drill", question: "q", answer: { type: "oddOneOut", options: ["a", "b"], correct: ["a", "b"] } },
    { type: "scenario", id: "s", mode: "branching", name: "S", nodes: [{ id: "a", choices: [{ text: "x", correct: true, next: "a" }, { text: "y" }] }] },
  ] }), "x.json");
  assert.deepEqual(bad.errors.map((e) => e.code), ["formatField", "formatRef", "formatLines", "formatOne", "scenarioLoop"]);
  assert.equal(pickFormat([{ type: "token" }], 6, () => 0).type, "token", "falls back to what exists");
});
