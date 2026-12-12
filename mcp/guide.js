// Condensed authoring rules for models; the full reference is docs/DECK_FORMAT.md.
export const AUTHORING_GUIDE = `DREM deck authoring guide

Deck (drem_create_deck "file"):
{ "format": "drem.deck", "version": 1,
  "deck": { "id": "<stable-kebab-id>", "name": "<display name in the user's language>",
            "kind": "language", "language": { "target": "ru", "native": "de" },
            "source": { "generator": "ai", "model": "<your model name>" } },
  "cards": [ ... ] }
- kind "language": learning a language; vocab cards allowed. kind "general": any other topic; set "contentLanguage" (e.g. "de") instead of "language"; no vocab cards. General decks are not read aloud unless "speech": true is set (only useful when the content is about a language).
- Before creating, call drem_list_library: reuse an existing deck (drem_add_cards) instead of creating a near-duplicate.

Cards (every card needs a unique, stable "id", e.g. "voda", "cloze-rad", "sec-012"; re-sending an id updates that card and keeps the learner's progress):
- vocab: { "id", "type": "vocab", "term": "вода́", "translation": "Wasser", "reading": "wadá", "explanation": "f.", "accept": [], "examples": [{ "text", "reading", "translation" }] }
  "term" is the correct spelling in the target language (Russian/Ukrainian: stress marks as U+0301), "reading" a pronunciation for the native speaker, "translation" in the native language.
- choice: { "id", "type": "choice", "question", "options": [2-8 texts], "answer": "<one option>" or [several options], "explanation" }
  Every answer must appear verbatim in "options". Distractors plausible and of similar length.
- text: { "id", "type": "text", "question", "answer", "accept": [alternatives], "explanation" }  Short answers (< 60 characters) are typed and checked.
- cloze: { "id", "type": "cloze", "text": "Я {{рад}} тебя́ ви́деть.", "translation", "hint", "options": ["рад", "ра́да", "ра́ды"] }  Exactly one {{gap}}; "options" include the right answer.
- concept (grammar rule or principle): { "id", "type": "concept", "title", "topic", "statement", "explanation", "examples": [...], "caution", "exercises": [ choice/text/cloze objects without "id" ] }

Text conventions: alternatives separated by ";" ("sprechen; reden"), optional parts in parentheses ("(der) Hund").
Never include "progress". Content must be correct and current; leave out anything you are unsure about.
Write questions, translations and explanations in the deck's native/content language.`;
