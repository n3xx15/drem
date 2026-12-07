// Local MCP server for Claude Desktop. Talks over stdio only: no network port, no remote service.
// It reads library.json and writes new decks to the inbox folder; the app imports them.
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import schema from "../schema/deck.schema.json" with { type: "json" };
import { createDataAccess, defaultDataDir } from "./data.js";
import { createTools, MAX_CARDS_PER_CALL, ToolError } from "./tools.js";

const VERSION = process.env.RECALLO_CONNECTOR_VERSION || "0.0.0-dev";
const tools = createTools(createDataAccess(defaultDataDir()), { schema });

const card = z.record(z.string(), z.unknown()).describe("One card; see recallo_get_format for the fields per type.");
const cards = z.array(card).min(1).max(MAX_CARDS_PER_CALL);
const deckFile = z.object({
  format: z.literal("recallo.deck"),
  version: z.literal(1),
  deck: z.object({
    id: z.string().optional().describe("Stable kebab-case id"),
    name: z.string().min(1),
    kind: z.enum(["language", "general"]),
    language: z.object({ target: z.string(), native: z.string() }).optional(),
    contentLanguage: z.string().optional(),
  }).passthrough(),
  cards,
}).passthrough().describe("A complete recallo.deck file");
const deckRef = z.string().min(1).describe("Deck id, external id or exact name from recallo_list_library");
const skipInvalid = z.boolean().optional().describe("Queue the valid cards even if some are invalid (default false)");

const READ = { readOnlyHint: true, openWorldHint: false };
const WRITE = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false };

const server = new McpServer({ name: "recallo", version: VERSION }, {
  instructions: "Recallo is the user's offline flashcard app. Call recallo_get_format before writing cards, recallo_list_library to find existing decks, "
    + "then recallo_create_deck or recallo_add_cards. New cards are queued in a local inbox and appear in Recallo automatically. "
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

register("recallo_get_format", {
  title: "Deck format",
  description: "Returns the authoring guide, card types, supported languages and the JSON schema of Recallo decks. Call before creating cards.",
  annotations: READ,
}, () => tools.getFormat());

register("recallo_list_library", {
  title: "List folders and decks",
  description: "Lists the user's folders and decks with card counts, due cards and phase distribution, plus imports still waiting in the inbox.",
  annotations: READ,
}, () => tools.listLibrary());

register("recallo_get_deck", {
  title: "Show deck cards",
  description: "Lists the cards of one deck (id, type, question/term, answer, phase, correct/wrong counts). Use it to avoid duplicates.",
  inputSchema: { deck: deckRef, offset: z.number().int().min(0).optional(), limit: z.number().int().min(1).max(500).optional() },
  annotations: READ,
}, (a) => tools.getDeck(a));

register("recallo_get_weak_cards", {
  title: "Find weak cards",
  description: "Cards the user often gets wrong, most mistakes first. Useful for targeted practice cards or explanations.",
  inputSchema: { deck: deckRef.optional(), limit: z.number().int().min(1).max(500).optional() },
  annotations: READ,
}, (a) => tools.weakCards(a));

register("recallo_validate_deck", {
  title: "Validate a deck",
  description: "Checks a recallo.deck file with the app's own import rules without saving anything. Returns invalid cards with reasons.",
  inputSchema: { file: deckFile },
  annotations: READ,
}, (a) => tools.validateDeck(a));

register("recallo_create_deck", {
  title: "Create a deck",
  description: "Queues a new deck for import into Recallo. If a deck with the same id (or name and language) exists, the cards are merged into it "
    + "and cards with known ids are updated while keeping progress. Optional folder path, e.g. [\"Russisch\", \"Grammatik\"].",
  inputSchema: { file: deckFile, folder: z.array(z.string().min(1)).max(8).optional(), skipInvalid },
  annotations: WRITE,
}, (a) => tools.createDeck(a));

register("recallo_add_cards", {
  title: "Add cards to a deck",
  description: "Queues cards for an existing deck. Cards with an id that already exists in the deck update that card and keep its progress.",
  inputSchema: { deck: deckRef, cards, skipInvalid },
  annotations: WRITE,
}, (a) => tools.addCards(a));

await server.connect(new StdioServerTransport());
