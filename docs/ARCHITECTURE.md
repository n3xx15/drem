# Architecture

## Overview

```mermaid
flowchart LR
  subgraph Main["Electron main process (electron/)"]
    M[main.js<br/>window, app:// protocol,<br/>network block, IPC]
    S[storage.js<br/>atomic JSON, backups]
  end
  subgraph Renderer["Sandboxed renderer (src/)"]
    UI[ui/<br/>views, dialogs, components]
    C[core/<br/>scheduler, card types,<br/>languages, io, migrations]
  end
  P[preload.cjs<br/>narrow API]
  UI --> C
  UI <-->|window.drem| P
  P <-->|IPC, sender checked| M
  M --> S
  S --> F[(%APPDATA%\Lernsystem\library.json)]
  X[mcp/ connector<br/>started by Claude Desktop] -.->|read| F
  X -->|deck files| IN[(inbox/)]
  IN -->|electron/inbox.js| M
```

Three layers with one-way dependencies:

1. **Core (`src/core`)** – pure domain logic as ES modules. No DOM, no Electron, no I/O. Runs in the renderer and in Node.js tests.
2. **UI (`src/ui`)** – renders views from a single store, calls core functions, talks to the main process only through `window.drem`.
3. **Main (`electron/`)** – window, security hardening, custom protocol, file dialogs and storage.

## Core modules

| Module | Responsibility |
|---|---|
| `app.js` | Product name, format and schema versions |
| `dates.js`, `random.js` | Local calendar dates, shuffling, ids |
| `settings.js` | Defaults and a deep merge that keeps unknown keys |
| `scheduler.js` | Six-phase Leitner logic: `applyResult`, `dueDate`, `isDue` |
| `text.js` | Answer normalisation per language, alternatives, copy comparison |
| `languages/` | Language packs and keyboard layouts |
| `cardTypes/` | One module per card type plus shared exercise builders |
| `library.js` | Library factories, decks, folders, statistics |
| `study/session.js` | Due cards, building exercises, checking answers, recording results |
| `cardTypes/formats.js` | Answer formats shared by `decision` and `drill`: validation, phase-based choice, exercises |
| `study/grading.js` | Grader interface; the deterministic grader is the only implementation |
| `io/` | Deck/bundle/CSV import and export, legacy format, text decoding |
| `migrations.js` | Schema migrations of stored data |

## Data model (schema version 4)

```text
Library
├─ schemaVersion: 4
├─ settings      { intervals, choiceUntilPhase, spelling {when, mode, showSeconds, autoAdvance}, scaffold, scaffoldUntilPhase,
│                  matching, keyboard, uiLanguage, theme, … }
├─ folders[]     { id, name, parentId }
├─ decks[]       { id, name, kind: language|general, language {target,native}, contentLanguage,
│                  folderId, description, tags, source, externalId }
└─ cards[]       { id, deckId, type, content{…type specific…}, tags, source, suspended,
                   progress { phase, due, correct, wrong, lastReviewed }, state, externalId }
```

- **Content and progress are separated** (`content` vs. `progress`), so imports can replace content without touching progress and exports can omit progress.
- `externalId` holds the id from an imported file; it is the key for updates on re-import.
- Unknown fields at any level are preserved.

## Card types

Every card type module exports the same interface and registers in `cardTypes/index.js`:

```js
export default {
  type: "vocab",
  label: "Vokabel",
  fromImport(raw) { /* validate & normalise → content, throw CardError */ },
  toExport(content) { /* → flat object for files */ },
  title(content), subtitle(content), searchText(content),
  buildExercise(ctx) { /* → exercise for the current phase */ },
};
```

`buildExercise` receives a context with the card, deck, settings, languages (`target`, `native`, `content`), `choicePhase` (phase ≤ `choiceUntilPhase`), an injectable `rng` (deterministic in tests), `pool(select)` – candidate values from compatible decks for distractors (same language pair for language decks, same deck for general decks) – and `nodes(ids)`, which resolves playbook node ids within the deck.

An exercise is one of:

```js
{ mode: "choice", prompt, options, correct: [indices], multi, spelling?: { text, lang } }
{ mode: "write",  prompt, answer, accepted, lang, keyboard, scaffold?: { kind: "letters", tiles } | { kind: "hint", pattern } }
{ mode: "self",   prompt, answer }
{ mode: "order",  prompt, items (shuffled), answer (correct order), lang, free? }   // free: assembly, not all items needed
{ mode: "match",  prompt, left, right (shuffled), answer: [right index per left] }
{ mode: "slots",  prompt, parts, bank (shuffled), accepted: [[texts] per gap] }
{ mode: "bucket", prompt, buckets, items (shuffled), answer: [bucket per item] }
{ mode: "lines",  prompt, lines, answer: [line numbers from 1] }
{ mode: "chain",  title, target, entry, steps: [{ exercise, node, outcome }] }   // scenario; the UI plays the steps one by one
// plus intro: true (show concept first), exerciseIndex (concept rotation) and strict: true (playbook: no "typo" override)
```

`checkResponse(exercise, response, settings)` evaluates all modes centrally through a grader (`study/grading.js`). Grading is an interface so the rule "objective, offline, no self-assessment as signal" lives in one place; the deterministic grader (normalised exact match, set and order comparison) is the only implementation. An external grader – e.g. a language model through the Claude connector – is deliberately out of scope: it would need the network, and DREM stays offline. `spelling` is only a candidate: `needsSpelling(exercise, { correct, isNew }, settings)` decides after the answer whether the spelling practice follows (setting `spelling.when`, words of up to three letters skipped). `scaffoldFor()` adds help to writing exercises in phases up to `scaffoldUntilPhase`. The UI renders exercises generically; only the feedback detail (`ui/cardViews.js`) and the editor fields are type specific.

**Adding a card type:** create `src/core/cardTypes/<type>.js`, register it, add editor fields and a detail renderer in `ui/cardViews.js`, extend the JSON schema and add tests.

## Language packs and keyboards

```js
{ code: "ru", name: "Russisch", nativeName: "Русский", script: "Cyrl", dir: "ltr",
  marks: ["́", "̀"],   // ignored when matching answers (pronunciation aids only)
  foldings: [["ё", "е"]],         // letters treated as equal when matching
  layouts: ["ru-gost"] }          // keyboard layouts, first = default (national standard)
```

Keyboard layouts (`languages/keyboards.js`) map physical key positions (`KeyboardEvent.code`) to characters. This drives three features: the on-screen keyboard, typing the target script on any hardware keyboard, and highlighting the next key when copying a word. Host layouts label the on-screen keys with the user's own keyboard; `identifyHostLayout` matches the Keyboard API result to a known layout.

**Adding a language:** add a pack in `languages/index.js`, a layout in `languages/keyboards.js` if needed, extend the `languageCode` enum in the schema and add a test.

## Study flow

```text
dueCards ─▶ buildExercise ─▶ [intro] ─▶ ask ─▶ answered ─▶ [spelling: look ─▶ write ─▶ (look again)… until correct] ─▶ recordResult ─▶ next
                                                     └─ wrong & repeatWrongInSession ─▶ re-queued (no phase change)
```

## Inbox and Claude connector

- `mcp/` is a separate Node.js program (bundled into a `.mcpb` by `scripts/mcpb.mjs`). It imports `src/core` for parsing, validation and statistics, reads `library.json` and writes deck files into `inbox/`. It never writes the library.
- Inbox files are standard `drem.deck` files with an optional top-level `inbox` object: `{ "deckId": "<library deck id>" }` targets an existing deck, `{ "folder": ["A", "B"] }` places a new deck into that folder path.
- `electron/inbox.js` watches the folder (plus a check on window focus), lists pending files and moves processed files to `imported/` or `failed/`.
- `src/ui/inbox.js` imports deck files through `src/ui/importer.js`, the same code the import dialog uses, and applies change files (`drem.changes`) with `src/core/io/changes.js` (validate all, then apply). It defers while a study session is active; the main process backs up the library before change files are processed.

## Persistence and migrations

- The main process reads `library.json`; if missing, it offers the predecessor's file (read only).
- The renderer runs `migrate(raw)`: steps `N → N+1` are applied in order (`STEPS` in `migrations.js`). Before migrating an existing file, the main process writes a backup.
- Data with a higher schema version than the app knows is rejected and never overwritten.

**Changing the data model:** increase `SCHEMA_VERSION`, add a step `STEPS[old] = (data) => newData`, keep unknown fields, add a test with a fixture of the old format.

## Localisation

- The core never produces user-facing text. Errors are `AppError`/`CardError` objects with a `code` and `params` (`src/core/errors.js`); the English `message` is only a fallback for logs.
- `src/ui/i18n.js` provides `t(key, params)`. Catalogs live in `src/ui/locales/<code>.js` as nested objects; `{name}` placeholders are interpolated and plural values (`{ one, other, … }`) are chosen with `Intl.PluralRules` from `params.count`.
- Language and region names come from `Intl.DisplayNames`, dates from `Intl.DateTimeFormat`, keyboard layout names are composed from language, region and a variant (variants starting with `@` are translation keys).
- The UI locale is `settings.uiLanguage` (`"auto"` or a catalog code). `"auto"` uses the operating system's preferred languages (`app.getPreferredSystemLanguages()`), falling back to English. Changing it re-renders immediately.
- `tests/i18n.test.js` fails if catalogs differ in keys or placeholders, if a key used in the source is missing, or if a card type, editor field, keyboard variant or error code has no translation.

**Adding a UI language:** copy `src/ui/locales/en.js` to `<code>.js`, translate the values (keep keys and placeholders), register it in `CATALOGS` in `src/ui/i18n.js`, and add the language to the NSIS installer (`MUI_LANGUAGE` plus `LangString` entries).

## UI

- `store.js` holds library, view state and session; `store.commit()` saves (debounced) and re-renders.
- Each render creates a fresh container, so delegated event listeners never accumulate.
- Every string from user data passes through `esc()` before being placed into HTML.
- Views: `sidebar`, `pages` (home, folder, deck), `study`, `settings`; dialogs in `dialogs.js`.
