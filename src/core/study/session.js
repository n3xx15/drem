import { getCardType } from "../cardTypes/index.js";
import { scenarioUnlocked } from "../cardTypes/scenario.js";
import { today as todayIso } from "../dates.js";
import { activeCards, compatibleDeckIds, deckById, deckLanguages } from "../library.js";
import { shuffle } from "../random.js";
import { applyResult, isDue } from "../scheduler.js";
import { deckSpeaks } from "../speech.js";
import { graphemes, withoutMarks } from "../text.js";
import { getGrader } from "./grading.js";

/** Cards for a study round, most overdue first, then shuffled. */
export function dueCards(library, deckId, { practice = false, today = todayIso(), rng = Math.random } = {}) {
  let cards = activeCards(library, deckId).filter((c) => c.type !== "scenario" || scenarioUnlocked(c, library.cards));
  if (!practice) {
    cards = cards
      .filter((c) => isDue(c.progress, today))
      .sort((a, b) => a.progress.due.localeCompare(b.progress.due) || a.progress.phase - b.progress.phase);
    const limit = Number.parseInt(library.settings.sessionLimit, 10) || 0;
    if (limit > 0) cards = cards.slice(0, limit);
  }
  return shuffle(cards, rng);
}

export function buildExercise(library, card, { isRepeat = false, rng = Math.random } = {}) {
  const deck = deckById(library, card.deckId);
  const settings = library.settings;
  const compatible = compatibleDeckIds(library, deck);
  const others = library.cards.filter((o) => o.id !== card.id && compatible.has(o.deckId));
  const ctx = {
    card, deck, settings, rng, isRepeat,
    langs: deckLanguages(deck),
    isLanguageDeck: deck.kind === "language",
    speaks: deckSpeaks(deck),
    choicePhase: card.progress.phase <= settings.choiceUntilPhase,
    pool: (select) => others.map(select).filter((v) => typeof v === "string" && v.trim()),
    nodes: (ids) => ids.map((id) => library.cards.find((o) => o.deckId === card.deckId && o.type === "decision" && o.externalId === id) ?? null),
  };
  return getCardType(card.type).buildExercise(ctx);
}

/** response: array of option indices (choice), string (write), item indices in chosen order (order) or boolean (self). */
export function checkResponse(exercise, response, settings) {
  return getGrader().grade(exercise, response, settings);
}

export function recordResult(card, correct, exercise, settings, today = todayIso()) {
  card.progress = applyResult(card.progress, correct, settings, today);
  if (exercise.exerciseIndex != null) card.state = { ...card.state, lastExercise: exercise.exerciseIndex };
}

const SHORT_WORD = 3;

/**
 * Whether the spelling practice follows a choice answer.
 * isNew: the card has never been answered before (and this is not a repetition in the round).
 */
export function needsSpelling(exercise, { correct, isNew }, settings) {
  const sp = exercise.spelling;
  if (!sp) return false;
  const letters = graphemes(withoutMarks(sp.text, sp.lang)).filter((c) => /\p{L}/u.test(c)).length;
  if (letters <= SHORT_WORD) return false;
  switch (settings.spelling.when) {
    case "always": return true;
    case "newAndWrong": return isNew || !correct;
    case "wrong": return !correct;
    case "new": return isNew;
    default: return false;
  }
}
