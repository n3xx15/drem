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

Playbooks (procedures and decision chains, e.g. offensive security, incident response, troubleshooting) – a general deck with:
- deck "stages": [{ "id": "recon", "label": "Aufklärung" }, ...] in the order of the procedure (free per playbook, domain-neutral).
- decision: { "id", "type": "decision", "stage": "<stage id>", "title", "state": "<what the learner sees – the trigger>", "decision": "<the right move in words>", "rationale": "<why>",
    "answer": <checkable answer>, "tools": [{ "name", "example" }], "parent": "<node id>", "next": ["<node id>", ...] }
  "answer" is checked strictly (no fuzzy matching, no self-assessment), so give generous "accept" synonyms:
    { "type": "token", "canonical": "Null-Session", "accept": ["null session", "anonymous login", ...] }
    { "type": "cloze", "text": "… {{gap}} …", "accept": [...] }
    { "type": "multiselect", "options": [...], "correct": [all right options] }
    { "type": "ordering", "items": [steps in the correct order] }
  Phases 1–2 ask the learner to recognise "decision" among other decisions (same stage first), later phases ask for "answer".
  Answers are about the move, never tool syntax; tools are reference only and are never asked.
- scenario: { "id", "type": "scenario", "name", "target": { "os": "Linux", "role": "Fileserver" }, "entry_state", "steps": [{ "node": "<decision id>", "outcome": "<fixed result revealed after the step>" }] }
  Played blind as a chain once all its nodes reached phase 3; passed only if every step is right.
- Branching scenario (self-contained, always due): { "id", "type": "scenario", "mode": "branching", "name", "entry_state",
    "nodes": [{ "id", "state", "choices": [{ "text", "correct": true, "outcome", "next": "<node id>" }, { "text", "outcome": "<dead end>" }] }] }
  Exactly one correct choice per node; a wrong choice shows its outcome, then the right path continues.

Click formats (no typing, exact checks) – usable as "answer" of decision cards and of drill cards. "answer" may be a LIST of formats;
the Leitner phase picks one (default 1–2: single/oddOneOut, 3–4: multiselect/matching/wordbank/bucketing/token/cloze,
5–6: ordering/assembly/selectLines; override with "phases": [n, …]):
  { "type": "single", "options": [...], "correct": "<option>" }            { "type": "oddOneOut", "options": [...], "correct": "<the odd one>" }
  { "type": "matching", "left": [...], "right": [... may include distractors], "pairs": [[0, 0], [1, 2]] }
  { "type": "wordbank", "text": "nmap {{1}} {{2}} <IP>", "bank": [...], "gaps": { "1": ["-p-"], "2": ["-sV"] } }
  { "type": "assembly", "bank": [...], "correct": [pieces in order] }
  { "type": "bucketing", "buckets": ["Passive", "Active"], "items": [...], "assign": { "<item>": "<bucket>" } }
  { "type": "selectLines", "artifact": "<tool output>", "correct_lines": [line numbers from 1] }
- drill: { "id", "type": "drill", "title", "question", "answer": <format or list>, "explanation" } – a stand-alone exercise;
  unlike decisions it may ask for command syntax (word bank / assembly).

Text conventions: alternatives separated by ";" ("sprechen; reden"), optional parts in parentheses ("(der) Hund").
Never include "progress". Content must be correct and current; leave out anything you are unsure about.
Write questions, translations and explanations in the deck's native/content language.`;
