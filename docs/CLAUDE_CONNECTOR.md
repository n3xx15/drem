# Claude connector (MCP)

The Recallo connector lets [Claude Desktop](https://claude.com/download) work with your decks directly: *"Make me 30 Russian A1 words about food and put them into my Russisch folder"*, *"Which words do I keep getting wrong? Add cloze cards for them."* or *"I already know the first 20 words of this deck – move them to phase 4."*

It is a small local [MCP](https://modelcontextprotocol.io/) server, packaged as a Claude Desktop extension (`.mcpb`). It is optional and installed separately from the app.

## Installation

1. Install Recallo 1.4 or newer and start it once (1.3 imports new decks, but not changes to existing cards).
2. Download `Recallo-Claude-Connector-<version>.mcpb` from the [latest release](https://github.com/n3xx15/recallo/releases/latest) and check it against `SHA256SUMS.txt`, just like the installer.
3. Install it in Claude Desktop (it includes the Node.js runtime the connector needs):
   1. Open **Settings** in Claude Desktop.
   2. Open the extensions page: **Settings → Desktop app → Manage** (next to *Extensions*); in the older settings layout **Settings → Extensions**.
   3. Click **Advanced settings** and, in the *Extension Developer* section, **Install Extension…**.
   4. Select the `.mcpb` file and confirm with **Install**. Restart Claude Desktop if the tools do not show up.

   Dragging the file into a **chat** only attaches it to the message; drop it onto the extensions page instead. Double-clicking the file works only if Windows associates `.mcpb` with Claude Desktop. On Team/Enterprise plans an owner may have to allow custom extensions.
4. Ask Claude something like *"Show my Recallo decks"*. Claude Desktop asks you to allow each tool the first time.

Update by installing the newer `.mcpb` the same way. The connector version matches the Recallo release it came with; older connectors keep working with newer apps; for editing existing cards both need to be 1.4 or newer.

## How it works

```mermaid
flowchart LR
  C[Claude Desktop] <-->|stdio| S[Recallo connector]
  S -->|read only| L[(library.json)]
  S -->|new file| I[(inbox/)]
  I -->|import, same rules as Importieren| A[Recallo app]
  A --> L
```

- The connector **reads** `%APPDATA%\Lernsystem\library.json` to see folders, decks, cards and learning statistics.
- It **never writes** the library. New decks and cards are validated with the app's own import code and written as a deck file into `%APPDATA%\Lernsystem\inbox\`. Edits, progress changes and deletions are written there as a *change file*.
- Recallo watches that folder. While it runs, new files are imported within a second; otherwise at the next start. During a study round, imports wait until the round ends.
- Imported files move to `inbox\imported\` (kept 30 days), unreadable ones to `inbox\failed\`. A notification shows what was added.
- Cards with an `id` that already exists in the deck update that card **and keep its progress**, exactly like a manual re-import.
- **Change files apply completely or not at all.** Before applying one, Recallo saves a backup (`backups\library-before-changes-<time>.json`, last 20 kept); restore it with *Einstellungen → Daten → Sicherung wiederherstellen* if something went wrong. If a card was deleted in the meantime, the whole file is rejected and moved to `failed\`.

You can also drop deck files (`*.json`) into the inbox yourself; *Einstellungen → Daten → Eingang öffnen* opens the folder.

## Tools

| Tool | Access | Purpose |
|---|---|---|
| `recallo_get_format` | read | Authoring guide, card types, supported languages, JSON schema |
| `recallo_list_library` | read | Folders, decks with card counts, due cards, phase distribution, pending imports |
| `recallo_get_deck` | read | Cards of a deck (paged), to avoid duplicates |
| `recallo_get_weak_cards` | read | Cards with the most mistakes |
| `recallo_validate_deck` | read | Dry run with the app's import rules |
| `recallo_create_deck` | inbox | New deck (or merge into the deck with the same id / name and language), optional folder path |
| `recallo_add_cards` | inbox | Cards for an existing deck |
| `recallo_update_cards` | inbox (change) | Edit fields of cards (only the given fields change, progress kept) |
| `recallo_set_progress` | inbox (change) | Set phase 1–6 and/or due date, reset to new, pause/resume |
| `recallo_delete_cards` | inbox (change) | Delete cards with their progress (marked destructive, backup first) |
| `recallo_update_deck` | inbox (change) | Rename a deck, change its description, move it into a folder path |

Limits: 1000 new cards or 2000 changes per call. Changes are checked against your current library before they are queued, so Claude learns immediately about unknown cards or invalid values. If cards are invalid, nothing is queued; Claude gets the reasons and can fix them (or explicitly queue only the valid ones).

## Example prompts

- *"Create a Recallo deck 'Russisch – Küche (A1)' with 25 words, put it into Russisch/Wortschatz."*
- *"Add 10 more words to my deck Russisch – Grundwortschatz, no duplicates."*
- *"Look at my weak cards and add a concept card that explains the grammar behind them."*
- *"Make a general deck about the OSI model with 20 choice and text questions in German."*
- *"I know all words of lesson 1 already, put them into phase 5."*
- *"Add an example sentence to every card in Russisch – Verben that has none."*
- *"Reset all cards I got wrong more than three times and move the deck into Russisch/Wiederholung."*

## Privacy

The connector itself works **offline**: it opens no network port and makes no network requests. However, **what the tools return becomes part of your Claude conversation** and is processed by Anthropic like any other message: deck names, card content and – for `recallo_list_library`, `recallo_get_deck` and `recallo_get_weak_cards` – learning statistics (phases, correct/wrong counts). Recallo's app stays fully offline; only the conversation you start in Claude leaves your computer. Do not use the connector with decks containing confidential content.

## Troubleshooting

| Symptom | What to check |
|---|---|
| Claude says no library was found | Start Recallo once. The connector looks in `%APPDATA%\Lernsystem`. |
| Claude reports success but nothing appears | Is Recallo running and not in a study round? Look into `%APPDATA%\Lernsystem\inbox\`: files still there are pending, files in `failed\` could not be imported. If the inbox stays empty although Claude reported a file path, Claude Desktop may be running in a sandboxed (Microsoft Store/MSIX) package that redirects writes to `AppData`; please report this. |
| Dropping the file only attaches it to the chat / double-click does nothing | Use the extensions page: *Settings → Desktop app → Manage* (or *Settings → Extensions*) → *Advanced settings* → *Install Extension…*. |
| Tools are missing in Claude | *Settings → Extensions*: is "Recallo" enabled? Restart Claude Desktop after installing. |

## Development

```bash
npm test                  # includes tools and a stdio round trip with the MCP SDK client
npm run build:mcpb        # dist/Recallo-Claude-Connector-<version>.mcpb, verified by starting it
RECALLO_DATA_DIR=/tmp/x node mcp/server.js   # run against a test data folder
```

Code: `mcp/server.js` (MCP wiring), `mcp/tools.js` (tool logic), `mcp/data.js` (data folder, read-only library access, atomic inbox writes), `electron/inbox.js` and `src/ui/inbox.js` (import in the app).
