# Deck format reference

DREM imports and exports decks as JSON (`drem.deck`), several decks as a bundle (`drem.bundle`), vocabulary as CSV, and – for compatibility – the German format of the predecessor "Vokabeltrainer". The machine-readable definition is [`schema/deck.schema.json`](../schema/deck.schema.json).

## File structure

```json
{
  "$schema": "https://github.com/n3xx15/drem/blob/main/schema/deck.schema.json",
  "format": "drem.deck",
  "version": 1,
  "deck": { … },
  "cards": [ … ]
}
```

| Field | Required | Description |
|---|---|---|
| `format` | yes | Always `"drem.deck"`. |
| `version` | yes | Format version, currently `1`. Files with a higher version are rejected with a request to update the app. |
| `deck` | yes | Deck metadata. |
| `cards` | yes | List of cards. Invalid cards are skipped and reported; the rest is imported. |

## Deck

| Field | Required | Description |
|---|---|---|
| `id` | recommended | Stable identifier. Importing a file with a known deck `id` (or the same name and language) adds to / updates that deck. |
| `name` | yes | Display name. |
| `kind` | yes | `"language"` – learning a language; `"general"` – any other topic. |
| `language.target` | for `language` | Language being learned (ISO 639-1). |
| `language.native` | for `language` | Language of translations and explanations. |
| `contentLanguage` | for `general` | Language the questions are written in (default `de`). |
| `speech` | no | `true`/`false`: read cards aloud. Default: `true` for `language`, `false` for `general` decks. |
| `description`, `tags` | no | Free text / list of strings. |
| `source` | no | Provenance: `{ "generator": "ai" \| "human" \| "mixed", "model": "…", "author": "…", "url": "…", "note": "…" }`. |

Supported language codes: `ru`, `uk`, `bg`, `sr`, `el`, `de`, `en`, `fr`, `es`, `it`, `pl`, `cs`. A language deck is bound to its language pair for good.

## Common card fields

| Field | Description |
|---|---|
| `id` | Stable card id, unique within the deck. **Re-importing a card with the same id updates its content and keeps the learning progress.** Without an id, vocabulary is matched by `term` + `translation`; other types are always added. |
| `type` | `vocab`, `choice`, `text`, `cloze` or `concept`. |
| `tags` | List of strings. |
| `source` | As for decks. |
| `suspended` | `true` excludes the card from studying. |
| `progress` | `{ "phase": 1–6, "due": "YYYY-MM-DD" \| null }` – only in exports "with progress". Omit when sharing. |

Text conventions for answers: alternatives are separated by `;` (`"sprechen; reden"`), text in parentheses is optional (`"(der) Hund"`). Stress marks may be used in Cyrillic text (`вода́`); they are shown but ignored when checking answers.

## Card types

### `vocab`

```json
{ "id": "voda", "type": "vocab", "term": "вода́", "reading": "wadá", "translation": "Wasser",
  "explanation": "f.; Betonung auf der 2. Silbe",
  "examples": [{ "text": "Стака́н воды́", "reading": "stakán wadý", "translation": "ein Glas Wasser" }] }
```

`term` (correct spelling in the target language) and `translation` are required; `reading` (pronunciation), `explanation`, `accept` (further accepted spellings of the term) and `examples` are optional.

### `choice`

```json
{ "id": "sec-002", "type": "choice", "question": "Welche Schutzziele bilden die CIA-Triade?",
  "options": ["Vertraulichkeit", "Integrität", "Verfügbarkeit", "Anonymität"],
  "answer": ["Vertraulichkeit", "Integrität", "Verfügbarkeit"],
  "explanation": "Confidentiality, Integrity, Availability." }
```

`answer` is one option text or a list of option texts (several correct answers → learners must select all). Each answer must match an option exactly. 2–8 options. `keepOrder: true` disables shuffling.

### `text`

```json
{ "id": "sec-004", "type": "text", "question": "Wofür steht die Abkürzung MFA?",
  "answer": "Multi-Faktor-Authentifizierung", "accept": ["Mehr-Faktor-Authentifizierung", "Multi-Factor Authentication"] }
```

Short answers are typed and checked; answers longer than 60 characters or `"grading": "self"` use self-assessment. In the choice phases, answers of other `text` cards in the deck serve as options if there are enough.

### `cloze`

```json
{ "id": "cloze-rad", "type": "cloze", "text": "Я {{рад}} тебя́ ви́деть.", "translation": "Ich freue mich, dich zu sehen.",
  "hint": "froh (m.)", "options": ["рад", "ра́да", "ра́ды"] }
```

Exactly one gap in `{{ }}`. Optional `options` for the choice phases (otherwise other gaps/vocabulary of the same language are used), `accept`, `translation`, `hint`, `explanation`.

### `concept`

```json
{ "id": "R05", "type": "concept", "topic": "Adjektive", "title": "Adjektive passen sich dem Geschlecht an",
  "statement": "Adjektive enden männlich auf -ый oder -ой, weiblich auf -ая, sächlich auf -ое.",
  "explanation": "Das Adjektiv übernimmt das Geschlecht des Nomens.",
  "examples": [{ "text": "краси́вая сова́", "reading": "krassíwaja sawá", "translation": "schöne Eule" }],
  "caution": "Eine Frau sagt „Я ра́да“.",
  "exercises": [
    { "type": "choice", "question": "Wie heißt „weißer Kater“?", "options": ["бе́лый кот", "бе́лая кот", "бе́лое кот"], "answer": "бе́лый кот" },
    { "type": "text", "question": "Weibliche Endung von „краси́вый“?", "answer": "-ая" }
  ] }
```

A concept is shown in full the first time it comes up; afterwards one of its `exercises` (types `choice`, `text`, `cloze` with the same fields as the card types) is asked per review, rotating. In language decks, single answers written in the target script are typed with the on-screen keyboard from phase 3 on. Without exercises the learner assesses themselves.

## Playbooks (`decision` and `scenario`)

Playbooks teach *procedures*: the recurring decisions of a method (offensive security, incident response, troubleshooting, …) and how they chain. A playbook is a general deck with two card types. Example: [`examples/offsec-playbook.drem.json`](../examples/offsec-playbook.drem.json).

**Stages** are defined per deck, so playbooks are not tied to one domain:

```json
"deck": { "id": "offsec", "name": "Offensive security", "kind": "general", "contentLanguage": "en",
  "stages": [{ "id": "recon", "label": "Reconnaissance" }, { "id": "enumeration", "label": "Enumeration" }, "privesc"] }
```

`stages` is optional; its order is the order of the outline. When it is given, every node must use one of its ids. A stage id is 1–40 letters, digits, `-`, `_` or `.`.

### `decision`

A node: the right move at a given situation. `id` is required, because other nodes and scenarios refer to it.

```json
{ "id": "enum-smb-anon", "type": "decision", "stage": "enumeration", "parent": "recon-portscan",
  "title": "Check SMB without credentials",
  "state": "Port 445 is open, you have no credentials.",
  "decision": "Log on anonymously (null session) and list the shares",
  "rationale": "Misconfigured shares often expose files and user names without logon.",
  "answer": { "type": "token", "canonical": "null session", "accept": ["anonymous login", "anonymous logon"] },
  "tools": [{ "name": "smbclient", "example": "smbclient -L //<IP>/ -N" }],
  "next": ["enum-smb-loot"] }
```

| Field | Required | Description |
|---|---|---|
| `stage` | yes | Stage id (`phase` is accepted as an alias on import). |
| `title`, `state`, `decision` | yes | Short name, the triggering situation, and the right move in words. |
| `rationale` | no | Why – shown after answering. |
| `answer` | yes | Machine-checkable answer, see below. |
| `tools` | no | `[{ "name", "example", "note" }]` – reference only, never asked. |
| `parent`, `next`, `seeAlso` | no | Ids of related nodes (outline and "next" hints). |

`answer` – one format or a list, see [answer formats](#answer-formats-decision-and-drill). The original four, all graded strictly and offline (no fuzzy matching, no self-assessment, no "typo" override):

| `type` | Fields | Check |
|---|---|---|
| `token` | `canonical`, `accept` | typed; exact match after normalisation (case, spaces, surrounding quotes, dash characters) |
| `cloze` | `text` with one `{{gap}}`, `accept` | gap typed, same matching |
| `multiselect` | `options`, `correct` | exactly the right set |
| `ordering` | `items` in the correct order (or `correct` as an index list) | exact order |

Phases 1–2 ask to recognise `decision` among other decisions (same stage first, then other stages); from phase 3 the `answer` is asked. The phase limit follows the setting *Multiple choice*.

### `scenario`

A fixed path through the playbook. Each step names a node and the outcome that is revealed after the step, so the chain stays deterministic.

```json
{ "id": "scn-linux-smb-01", "type": "scenario", "name": "Linux file server, SMB open",
  "target": { "os": "Linux", "role": "file server" },
  "entry_state": "New target, only the IP address is known.",
  "steps": [
    { "node": "recon-portscan", "outcome": "Open: 22 (SSH), 139/445 (SMB). No credentials." },
    { "node": "enum-smb-anon", "outcome": "Null session allowed; share 'backups' is readable." }
  ] }
```

A scenario is due only once every node it uses has reached phase 3. It is played blind: the situation is the entry state or the previous outcome, node titles are hidden, every step asks the node's `answer`. A wrong step reveals the solution and the chain continues, but the scenario only counts as passed when every step is right. Scenarios have their own phase; a node is "mastered" when its scenarios reach phase 5–6.

## Answer formats (`decision` and `drill`)

Language-independent cards are graded only by exact selection, mapping, order or (for `token`/`cloze`) normalised exact text – no fuzzy matching, no self-assessment, no language model. `answer` is one format or a **list of formats**; the card's Leitner phase picks one:

| Format | Fields | Learner does | Default phases |
|---|---|---|---|
| `single` | `options`, `correct` (one) | picks the right option | 1–2 |
| `oddOneOut` | `options`, `correct` (the odd one) | picks what does *not* belong | 1–2 |
| `multiselect` | `options`, `correct` (list) | selects exactly the right set | 3–4 |
| `matching` | `left`, `right` (may hold extra distractors), `pairs` `[[l, r], …]` | assigns each left entry | 3–4 |
| `wordbank` | `text` with gaps `{{1}}`, `bank`, `gaps` `{ "1": ["-p-"] }` | fills gaps by clicking pieces | 3–4 |
| `bucketing` | `buckets`, `items`, `assign` `{ item: bucket }` | sorts every item into a bucket | 3–4 |
| `token` | `canonical`, `accept` | types a term | 3–4 |
| `cloze` | `text` with one `{{gap}}`, `accept` | types the gap | 3–4 |
| `ordering` | `items` in the right order | puts all steps in order | 5–6 |
| `assembly` | `bank`, `correct` (pieces in order) | builds a sequence; not all pieces are needed | 5–6 |
| `selectLines` | `artifact` (tool output), `correct_lines` (from 1) | marks the relevant lines | 5–6 |

`phases: [1, 2]` on a format overrides the defaults. Without a format for a phase DREM takes the nearest easier one, then a harder one. For `decision` cards without their own phase 1–2 format, phases 1–2 ask to recognise the `decision` text among other decisions.

```json
"answer": [
  { "type": "single", "phases": [1, 2], "options": ["SMB", "DNS", "SNMP"], "correct": "SMB" },
  { "type": "matching", "left": ["Port 445", "Port 53"], "right": ["SMB", "DNS", "RDP"], "pairs": [[0, 0], [1, 1]] },
  { "type": "selectLines", "artifact": "PORT     STATE\n22/tcp   open\n3306/tcp closed", "correct_lines": [2] }
]
```

### `drill`

A stand-alone exercise in one or more formats – for mappings, taxonomies and also command syntax (decisions stay syntax-free). Example deck: [`examples/network-drills.drem.json`](../examples/network-drills.drem.json).

```json
{ "id": "nmap-full", "type": "drill", "title": "Full TCP scan with versions",
  "question": "Build the command for a scan of all TCP ports with version detection.",
  "answer": { "type": "wordbank", "text": "nmap {{1}} {{2}} <IP>", "bank": ["-p-", "-sV", "-sU", "-O"], "gaps": { "1": ["-p-"], "2": ["-sV"] } },
  "explanation": "-p- scans all 65535 ports, -sV detects versions." }
```

### Branching scenario

A `scenario` with `"mode": "branching"` is self-contained: every node offers choices, exactly one is `correct`. A wrong choice shows its own `outcome` (often a dead end), then the chain continues on the right path; it is passed only if every choice was right. Branching scenarios are always due.

```json
{ "id": "scn-smb", "type": "scenario", "mode": "branching", "name": "File server, SMB open",
  "entry_state": "New target, only the IP is known.",
  "nodes": [
    { "id": "s1", "state": "First move?", "choices": [
      { "text": "Scan all TCP ports and detect services", "correct": true, "outcome": "Open: 445, 3389.", "next": "s2" },
      { "text": "Log on via RDP with default passwords", "outcome": "Account locked – dead end." } ] },
    { "id": "s2", "state": "Next?", "choices": [
      { "text": "List shares anonymously (null session)", "correct": true, "outcome": "Share 'backups' is readable." },
      { "text": "Launch an SMB exploit right away", "outcome": "The service crashes – dead end." } ] }
  ] }
```

## Bundles (several decks)

Exported from a folder. Importing recreates the sub-folder structure.

```json
{
  "format": "drem.bundle",
  "version": 1,
  "name": "Sprachen",
  "decks": [
    { "format": "drem.deck", "version": 1, "deck": { … }, "cards": [ … ], "folder": ["Russisch"] }
  ]
}
```

`folder` is the path of the deck relative to the exported folder.

## CSV (vocabulary only)

UTF-8 (other encodings are detected), separator `;`, `,` or tab, header row recommended:

```
term;reading;explanation;translation
вода́;wadá;"f.; Betonung auf der 2. Silbe";Wasser
```

Fields containing the separator must be quoted. Without a header: 2 columns = `term;translation`, 3 columns = `term;reading;translation`, 4+ columns = `term;reading;explanation;translation;phase;due`. German headers (`wort;lautschrift;erklaerung;uebersetzung`) are accepted.

## Legacy format

Files of the predecessor "Vokabeltrainer" (`kartei`, `sprache`, `uebersetzungssprache`, `vokabeln`, `regeln`) are converted automatically: vocabulary becomes `vocab`, rules become `concept` cards with `choice` exercises.

## Inbox files

Files placed in `%APPDATA%\Lernsystem\inbox\` (by the [Claude connector](CLAUDE_CONNECTOR.md) or by hand) are imported automatically. They are normal deck or bundle files and may carry an optional `inbox` object:

```json
{ "format": "drem.deck", "version": 1, "deck": { … }, "cards": [ … ],
  "inbox": { "folder": ["Russisch", "Wortschatz"] } }
```

| Field | Description |
|---|---|
| `inbox.deckId` | Internal id of an existing deck the cards go into. |
| `inbox.folder` | Folder path for a newly created deck (created if missing). |

Without these, a deck with the same `id` or the same name and language is extended, otherwise a new deck is created at the top level.

### Change files

Changes to existing content use their own format. All operations of a file are checked first and then applied together; if one fails, nothing changes. DREM writes a backup before applying.

```json
{ "format": "drem.changes", "version": 1, "operations": [
  { "op": "setProgress", "card": "<card id>", "phase": 4 },
  { "op": "setProgress", "card": "<card id>", "reset": true },
  { "op": "updateCard", "card": "<card id>", "fields": { "explanation": "f., Plural: во́ды" } },
  { "op": "deleteCard", "card": "<card id>" },
  { "op": "updateDeck", "deck": "<deck id>", "name": "Russisch – Essen", "folder": ["Russisch"] }
] }
```

| Operation | Fields |
|---|---|
| `setProgress` | `phase` 1–6 (due date as if just reached), `due` (`YYYY-MM-DD`, `"today"`, or `null` = never in phase 6), `reset: true` (new card, counters cleared), `suspended` |
| `updateCard` | `fields`: card fields as in the deck format; only the given ones change, `type` may change |
| `deleteCard` | – |
| `updateDeck` | `name`, `description`, `folder` (path of names, `[]` = top level) |

`card` and `deck` are internal ids from the library (the Claude connector resolves them).

## Versioning policy

- New optional fields can be added without changing `version`. Older app versions ignore them but keep them on re-export.
- Incompatible changes increase `version`. The app always imports all older versions.
