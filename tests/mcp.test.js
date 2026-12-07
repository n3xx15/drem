import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { importCards, parseImportFile, resolveImportDeck } from "../src/core/io/deckFile.js";
import { createFolder, emptyLibrary } from "../src/core/library.js";
import { createDataAccess, defaultDataDir } from "../mcp/data.js";
import { createTools, ToolError } from "../mcp/tools.js";

const root = fileURLToPath(new URL("..", import.meta.url));

function makeDataDir() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "recallo-mcp-"));
  const lib = emptyLibrary();
  const folder = createFolder(lib, "Sprachen");
  const parsed = parseImportFile(fs.readFileSync(path.join(root, "examples/russian-basics.recallo.json"), "utf8"), "x.json").decks[0];
  const { deck } = resolveImportDeck(lib, parsed.deck, "Russisch");
  deck.folderId = folder.id;
  importCards(lib, deck.id, parsed.cards);
  lib.cards[0].progress.wrong = 4;
  lib.cards[1].progress.wrong = 1;
  lib.cards[1].progress.correct = 3;
  fs.writeFileSync(path.join(dir, "library.json"), JSON.stringify(lib));
  return { dir, deck, lib };
}

const deckFile = (cards, deck = {}) => ({
  format: "recallo.deck", version: 1,
  deck: { id: "food-a1", name: "Essen", kind: "language", language: { target: "ru", native: "de" }, ...deck },
  cards,
});

test("data dir follows the app's fixed folder name", () => {
  assert.equal(defaultDataDir({ APPDATA: "C:\\Users\\a\\AppData\\Roaming" }, "win32"), path.join("C:\\Users\\a\\AppData\\Roaming", "Lernsystem"));
  assert.equal(defaultDataDir({ RECALLO_DATA_DIR: "/x" }, "win32"), "/x");
});

test("lists decks with folder path and finds weak cards", () => {
  const { dir, deck } = makeDataDir();
  const tools = createTools(createDataAccess(dir));
  const list = tools.listLibrary();
  assert.equal(list.libraryFound, true);
  assert.deepEqual(list.decks[0].folder, ["Sprachen"]);
  assert.equal(list.decks[0].id, deck.id);
  const weak = tools.weakCards({});
  assert.equal(weak.cards.length, 2);
  assert.equal(weak.cards[0].wrong, 4);
  assert.equal(tools.getDeck({ deck: deck.name, limit: 3 }).cards.length, 3);
  assert.throws(() => tools.getDeck({ deck: "nope" }), ToolError);
});

test("create deck writes an inbox file only, never library.json", () => {
  const { dir } = makeDataDir();
  const before = fs.readFileSync(path.join(dir, "library.json"), "utf8");
  const tools = createTools(createDataAccess(dir));
  const r = tools.createDeck({ file: deckFile([{ id: "hleb", type: "vocab", term: "хлеб", translation: "Brot" }]), folder: ["Sprachen", "Russisch"] });
  assert.equal(r.queued, true);
  assert.equal(r.cards.new, 1);
  assert.equal(fs.readFileSync(path.join(dir, "library.json"), "utf8"), before);
  const files = fs.readdirSync(path.join(dir, "inbox"));
  assert.equal(files.length, 1);
  assert.match(files[0], /^\d{8}-\d{6}-food-a1-[0-9a-f]{6}\.json$/);
  const written = JSON.parse(fs.readFileSync(path.join(dir, "inbox", files[0]), "utf8"));
  assert.deepEqual(written.inbox.folder, ["Sprachen", "Russisch"]);
  assert.equal(parseImportFile(JSON.stringify(written), files[0]).decks[0].cards.length, 1);
  assert.equal(tools.listLibrary().pendingImports[0].deck, "Essen");
});

test("invalid cards are reported and not queued unless asked", () => {
  const { dir } = makeDataDir();
  const tools = createTools(createDataAccess(dir));
  const file = deckFile([
    { id: "ok", type: "vocab", term: "хлеб", translation: "Brot" },
    { id: "bad", type: "choice", question: "?", options: ["a", "b"], answer: "c" },
  ]);
  const v = tools.validateDeck({ file });
  assert.equal(v.valid, 1);
  assert.equal(v.errors[0].card, 2);
  assert.equal(tools.createDeck({ file }).queued, false);
  assert.equal(fs.existsSync(path.join(dir, "inbox")), false);
  assert.equal(tools.createDeck({ file, skipInvalid: true }).cards.skippedInvalid, 1);
  assert.throws(() => tools.createDeck({ file: deckFile([{ type: "vocab", term: "a", translation: "b" }], { kind: "general", language: undefined }) }), /language deck/);
});

test("add cards targets the existing deck and detects updates", () => {
  const { dir, deck, lib } = makeDataDir();
  const tools = createTools(createDataAccess(dir));
  const known = lib.cards[0];
  const r = tools.addCards({ deck: deck.id, cards: [
    { id: known.externalId, type: known.type, ...known.content, explanation: "neu" },
    { id: "new-1", type: "vocab", term: "сыр", translation: "Käse" },
  ] });
  assert.equal(r.deck.existing, true);
  assert.deepEqual([r.cards.new, r.cards.updatesExisting], [1, 1]);
  const file = fs.readdirSync(path.join(dir, "inbox"))[0];
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, "inbox", file), "utf8")).inbox.deckId, deck.id);
});

test("stdio server answers MCP clients", async () => {
  const { dir } = makeDataDir();
  const transport = new StdioClientTransport({
    command: process.execPath, args: [path.join(root, "mcp/server.js")],
    env: { ...process.env, RECALLO_DATA_DIR: dir }, stderr: "ignore",
  });
  const client = new Client({ name: "test", version: "1.0.0" });
  await client.connect(transport);
  try {
    const { tools } = await client.listTools();
    assert.deepEqual(tools.map((t) => t.name).sort(), ["recallo_add_cards", "recallo_create_deck", "recallo_get_deck", "recallo_get_format",
      "recallo_get_weak_cards", "recallo_list_library", "recallo_validate_deck"]);
    const created = await client.callTool({ name: "recallo_create_deck", arguments: { file: deckFile([{ id: "voda2", type: "vocab", term: "вода́", translation: "Wasser" }]) } });
    assert.equal(JSON.parse(created.content[0].text).queued, true);
    const missing = await client.callTool({ name: "recallo_get_deck", arguments: { deck: "nope" } });
    assert.equal(missing.isError, true);
  } finally {
    await client.close();
  }
});
