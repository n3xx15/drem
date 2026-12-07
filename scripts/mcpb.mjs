// Builds the Claude Desktop extension (dist/Recallo-Claude-Connector-<version>.mcpb):
// one bundled server file, manifest, icon and the licenses of the bundled packages.
import { build } from "esbuild";
import { zipSync } from "fflate";
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
const out = path.join(root, "dist", "connector");
const target = path.join(root, "dist", `Recallo-Claude-Connector-${pkg.version}.mcpb`);

export const TOOLS = [
  ["recallo_get_format", "Deck format, card types, languages and authoring rules"],
  ["recallo_list_library", "Folders, decks, due cards and pending imports"],
  ["recallo_get_deck", "Cards of one deck"],
  ["recallo_get_weak_cards", "Cards the learner often gets wrong"],
  ["recallo_validate_deck", "Check a deck with the app's import rules"],
  ["recallo_create_deck", "Queue a new deck for import"],
  ["recallo_add_cards", "Queue cards for an existing deck"],
  ["recallo_update_cards", "Edit fields of existing cards, keeping progress"],
  ["recallo_set_progress", "Set phase or due date, reset or pause cards"],
  ["recallo_delete_cards", "Delete cards (backup first)"],
  ["recallo_update_deck", "Rename a deck or move it into a folder"],
];

fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(path.join(out, "server"), { recursive: true });

const result = await build({
  entryPoints: [path.join(root, "mcp", "server.js")],
  outfile: path.join(out, "server", "index.mjs"),
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node18",
  legalComments: "none",
  metafile: true,
  banner: { js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" },
  logLevel: "warning",
});

// Licenses of every package that ended up in the bundle.
const packages = new Map();
for (const input of Object.keys(result.metafile.inputs)) {
  const m = input.match(/node_modules\/((?:@[^/]+\/)?[^/]+)\//);
  if (!m || packages.has(m[1])) continue;
  const dir = path.join(root, "node_modules", m[1]);
  const meta = JSON.parse(fs.readFileSync(path.join(dir, "package.json"), "utf8"));
  const licenseFile = fs.readdirSync(dir).find((f) => /^licen[cs]e/i.test(f));
  packages.set(m[1], `${meta.name}@${meta.version} (${meta.license ?? "see text"})\n\n${licenseFile ? fs.readFileSync(path.join(dir, licenseFile), "utf8").trim() : ""}`);
}
fs.writeFileSync(path.join(out, "THIRD_PARTY_LICENSES.txt"), [...packages.values()].join("\n\n" + "-".repeat(72) + "\n\n") + "\n");

const manifest = {
  manifest_version: "0.3",
  name: "recallo",
  display_name: "Recallo",
  version: pkg.version,
  description: "Create, edit and schedule Recallo flashcards from Claude. Works locally, without network access.",
  long_description: "Lets Claude read your Recallo folders and decks, create decks and cards, edit cards, change learning progress and reorganise decks. "
    + "Everything is written as a file to a local inbox folder and applied by the Recallo app (with a backup before changes); "
    + "the connector never writes your library directly. Requires Recallo 1.4 or newer for changes.",
  author: { name: "n3xx15" },
  icon: "icon.png",
  server: {
    type: "node",
    entry_point: "server/index.mjs",
    mcp_config: {
      command: "node",
      args: ["${__dirname}/server/index.mjs"],
      env: { RECALLO_CONNECTOR_VERSION: pkg.version },
    },
  },
  tools: TOOLS.map(([name, description]) => ({ name, description })),
  keywords: ["flashcards", "vocabulary", "spaced repetition", "offline"],
  license: pkg.license,
  compatibility: { platforms: ["win32"], runtimes: { node: ">=18.0.0" } },
};
fs.writeFileSync(path.join(out, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
fs.copyFileSync(path.join(root, "build", "icon.png"), path.join(out, "icon.png"));

const files = {};
const add = (dir, prefix = "") => {
  for (const name of fs.readdirSync(dir)) {
    const p = path.join(dir, name);
    if (fs.statSync(p).isDirectory()) add(p, `${prefix}${name}/`);
    else files[`${prefix}${name}`] = new Uint8Array(fs.readFileSync(p));
  }
};
add(out);
fs.writeFileSync(target, zipSync(files, { level: 9 }));

// The bundle must start and list its tools, exactly as Claude Desktop would launch it.
async function verify() {
  const child = spawn(process.execPath, [path.join(out, "server", "index.mjs")], { stdio: ["pipe", "pipe", "inherit"], env: { ...process.env, RECALLO_DATA_DIR: path.join(out, ".verify") } });
  const send = (msg) => child.stdin.write(JSON.stringify(msg) + "\n");
  const replies = [];
  let buffer = "";
  const done = new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("connector did not answer")), 15000);
    child.stdout.on("data", (chunk) => {
      buffer += chunk;
      let i;
      while ((i = buffer.indexOf("\n")) >= 0) {
        replies.push(JSON.parse(buffer.slice(0, i)));
        buffer = buffer.slice(i + 1);
        if (replies.length === 1) {
          send({ jsonrpc: "2.0", method: "notifications/initialized" });
          send({ jsonrpc: "2.0", id: 2, method: "tools/list" });
        } else { clearTimeout(timer); resolve(); }
      }
    });
  });
  send({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "build", version: "1" } } });
  try {
    await done;
  } finally {
    child.kill();
  }
  const names = replies[1].result.tools.map((t) => t.name).sort();
  const expected = TOOLS.map(([n]) => n).sort();
  if (JSON.stringify(names) !== JSON.stringify(expected)) throw new Error(`tool list mismatch: ${names}`);
  fs.rmSync(path.join(out, ".verify"), { recursive: true, force: true });
}

await verify();
console.log(`✓ ${path.relative(root, target)} (${Math.round(fs.statSync(target).size / 1024)} KB, ${packages.size} bundled packages)`);
