// What a card reads aloud and how the text is prepared for a speech synthesizer.
import { withoutMarks } from "./text.js";

const GAP = /\{\{([^{}]+)\}\}/g;

export function speakable(text, lang) {
  // Stress marks (вода́) are reading aids for learners; voices pronounce better without them.
  return withoutMarks(String(text ?? "").replace(GAP, "$1"), lang).replace(/\s*;\s*/g, ", ").replace(/\s+/g, " ").trim();
}

/**
 * Text an exercise reads after answering. Language decks speak only the target language;
 * the learner's own language stays silent. General decks speak their content language.
 */
export function speechFor(text, lang, ctx) {
  if (!text || ctx.speaks === false) return undefined;
  if (ctx.isLanguageDeck) return lang === ctx.langs.target ? { text, lang } : undefined;
  return { text, lang: ctx.langs.content };
}

export const withSpeech = (exercise, speech) => (exercise && speech ? { ...exercise, speech } : exercise);

/** Whether a deck is read aloud: language decks by default, general decks (e.g. cyber security) only when switched on. */
export const deckSpeaks = (deck) => (typeof deck.speech === "boolean" ? deck.speech : deck.kind === "language");

/** Language for texts shown with a deck (examples, background), or null when the deck is not read aloud. */
export const deckSpeechLang = (deck) => {
  if (!deckSpeaks(deck)) return null;
  return deck.kind === "language" ? deck.language.target : deck.contentLanguage || "de";
};
