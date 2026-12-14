// Local MCP server for Claude Desktop. Talks over stdio only: no network port, no remote service.
// It reads library.json and writes new decks to the inbox folder; the app imports them.
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import schema from "../schema/deck.schema.json" with { type: "json" };
import { createDataAccess, defaultDataDir } from "./data.js";
import { createTools, MAX_CARDS_PER_CALL, ToolError } from "./tools.js";

const VERSION = process.env.DREM_CONNECTOR_VERSION || "0.0.0-dev";
const tools = createTools(createDataAccess(defaultDataDir()), { schema });

const card = z.record(z.string(), z.unknown()).describe("One card; see drem_get_format for the fields per type.");
const cards = z.array(card).min(1).max(MAX_CARDS_PER_CALL);
const deckFile = z.object({
  format: z.literal("drem.deck"),
  version: z.literal(1),
  deck: z.object({
    id: z.string().optional().describe("Stable kebab-case id"),
    name: z.string().min(1),
    kind: z.enum(["language", "general"]),
    language: z.object({ target: z.string(), native: z.string() }).optional(),
    contentLanguage: z.string().optional(),
    speech: z.boolean().optional().describe("Read aloud; default true for language decks, false for general decks"),
    stages: z.array(z.union([z.string(), z.object({ id: z.string(), label: z.string().optional() })])).optional().describe("Playbook stages in procedure order"),
  }).passthrough(),
  cards,
}).passthrough().describe("A complete drem.deck file");
const deckRef = z.string().min(1).describe("Deck id, external id or exact name from drem_list_library");
const skipInvalid = z.boolean().optional().describe("Queue the valid cards even if some are invalid (default false)");

const cardRef = z.string().min(1).describe("Card id from drem_get_deck (internal id or the card's own id)");
const READ = { readOnlyHint: true, openWorldHint: false };
const EDIT = { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false };
const DELETE = { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false };
const WRITE = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false };

const server = new McpServer({ name: "drem", version: VERSION }, {
  instructions: "DREM is the user's offline flashcard app. Call drem_get_format before writing cards, drem_list_library to find existing decks, "
    + "then drem_create_deck or drem_add_cards. Existing cards can be edited, rescheduled or deleted with drem_update_cards, "
    + "drem_set_progress and drem_delete_cards. Changes are queued in a local inbox and DREM applies them automatically. "
    + "Cards written by you are imported as they are, so keep the content correct.",
});

function register(name, config, fn) {
  server.registerTool(name, config, async (args) => {
    try {
      return { content: [{ type: "text", text: JSON.stringify(fn(args ?? {}), null, 2) }] };
    } catch (e) {
      const message = e instanceof ToolError ? e.message : `Unexpected error: ${e?.message ?? e}`;
      return { isError: true, content: [{ type: "text", text: message }] };
    }
  });
}

register("drem_get_format", {
  title: "Deck format",
  description: "Returns the authoring guide, card types, supported languages and the JSON schema of DREM decks. Call before creating cards.",
  annotations: READ,
}, () => tools.getFormat());

register("drem_list_library", {
  title: "List folders and decks",
  description: "Lists the user's folders and decks with card counts, due cards and phase distribution, plus imports still waiting in the inbox.",
  annotations: READ,
}, () => tools.listLibrary());

register("drem_get_deck", {
  title: "Show deck cards",
  description: "Lists the cards of one deck (id, type, question/term, answer, phase, due, correct/wrong counts). Use it to avoid duplicates "
    + "and to get card ids for changes. details: true adds all fields of each card (needed before editing).",
  inputSchema: { deck: deckRef, offset: z.number().int().min(0).optional(), limit: z.number().int().min(1).max(500).optional(), details: z.boolean().optional() },
  annotations: READ,
}, (a) => tools.getDeck(a));

register("drem_get_weak_cards", {
  title: "Find weak cards",
  description: "Cards the user often gets wrong, most mistakes first. Useful for targeted practice cards or explanations.",
  inputSchema: { deck: deckRef.optional(), limit: z.number().int().min(1).max(500).optional() },
  annotations: READ,
}, (a) => tools.weakCards(a));

register("drem_validate_deck", {
  title: "Validate a deck",
  description: "Checks a drem.deck file with the app's own import rules without saving anything. Returns invalid cards with reasons.",
  inputSchema: { file: deckFile },
  annotations: READ,
}, (a) => tools.validateDeck(a));

register("drem_create_deck", {
  title: "Create a deck",
  description: "Queues a new deck for import into DREM. If a deck with the same id (or name and language) exists, the cards are merged into it "
    + "and cards with known ids are updated while keeping progress. Optional folder path, e.g. [\"Russisch\", \"Grammatik\"].",
  inputSchema: { file: deckFile, folder: z.array(z.string().min(1)).max(8).optional(), skipInvalid },
  annotations: WRITE,
}, (a) => tools.createDeck(a));

register("drem_add_cards", {
  title: "Add cards to a deck",
  description: "Queues cards for an existing deck. Cards with an id that already exists in the deck update that card and keep its progress.",
  inputSchema: { deck: deckRef, cards, skipInvalid },
  annotations: WRITE,
}, (a) => tools.addCards(a));

register("drem_set_progress", {
  title: "Change learning progress",
  description: "Sets the phase (1-6) of cards, their due date (YYYY-MM-DD or \"today\"; null = never in phase 6), resets them to new (reset: true) "
    + "or pauses them (suspended). Setting a phase without due schedules the card as if it had just reached that phase. "
    + "Only change progress when the user asks for it, e.g. \"I already know these words\".",
  inputSchema: {
    changes: z.array(z.object({
      card: cardRef,
      phase: z.number().int().min(1).max(6).optional(),
      due: z.union([z.string(), z.null()]).optional(),
      reset: z.boolean().optional(),
      suspended: z.boolean().optional(),
    })).min(1).max(2000),
  },
  annotations: EDIT,
}, (a) => tools.setProgress(a));

register("drem_update_cards", {
  title: "Edit cards",
  description: "Changes fields of existing cards (e.g. fix a translation, add an example or explanation). Only the given fields change; "
    + "learning progress is kept. Fields as in drem_get_format; get the current ones with drem_get_deck details: true.",
  inputSchema: { cards: z.array(z.object({ card: cardRef, fields: z.record(z.string(), z.unknown()) })).min(1).max(2000) },
  annotations: EDIT,
}, (a) => tools.updateCards(a));

register("drem_delete_cards", {
  title: "Delete cards",
  description: "Deletes cards including their learning progress. DREM makes a backup before applying it. Only use when the user asks to remove cards.",
  inputSchema: { cards: z.array(cardRef).min(1).max(2000) },
  annotations: DELETE,
}, (a) => tools.deleteCards(a));

register("drem_update_deck", {
  title: "Update a deck",
  description: "Renames a deck, changes its description, moves it into a folder path (missing folders are created; [] = top level) or switches speech output on or off.",
  inputSchema: { deck: deckRef, name: z.string().min(1).optional(), description: z.string().optional(), folder: z.array(z.string().min(1)).max(8).optional(),
    speech: z.boolean().optional().describe("Read cards aloud (useful for language content, rarely for other topics)") },
  annotations: EDIT,
}, (a) => tools.updateDeck(a));

await server.connect(new StdioServerTransport());
