// Semantic versioning from Conventional Commits.
//   node scripts/version.mjs next            -> next release version, e.g. 1.3.0
//   node scripts/version.mjs notes <version> -> Markdown release notes since the last tag
// Rules: "type!:" or "BREAKING CHANGE" -> major, "feat" -> minor, everything else -> patch.
// Without any release tag the version in package.json is the first release.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const git = (...args) => execFileSync("git", args, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();

function lastTag() {
  try {
    return git("describe", "--tags", "--abbrev=0", "--match", "v[0-9]*.[0-9]*.[0-9]*");
  } catch {
    return null;
  }
}

function commitsSince(tag) {
  const range = tag ? [`${tag}..HEAD`] : [];
  const log = git("log", ...range, "--no-merges", "--format=%H%x1f%s%x1f%b%x1e");
  return log.split("\x1e").map((c) => c.trim()).filter(Boolean).map((c) => {
    const [hash, subject, body = ""] = c.split("\x1f");
    const m = subject.match(/^(\w+)(\([^)]*\))?(!)?:\s*(.+)$/);
    return {
      hash: hash.slice(0, 7),
      type: m ? m[1] : "other",
      scope: m?.[2]?.slice(1, -1) ?? "",
      breaking: Boolean(m?.[3]) || /BREAKING CHANGE/.test(body),
      text: m ? m[4] : subject,
    };
  });
}

function bump(version, commits) {
  const [major, minor, patch] = version.split(".").map(Number);
  if (commits.some((c) => c.breaking)) return `${major + 1}.0.0`;
  if (commits.some((c) => c.type === "feat")) return `${major}.${minor + 1}.0`;
  return `${major}.${minor}.${patch + 1}`;
}

export function nextVersion() {
  const tag = lastTag();
  if (!tag) return JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")).version;
  return bump(tag.slice(1), commitsSince(tag));
}

const SECTIONS = [
  ["Breaking changes", (c) => c.breaking],
  ["Features", (c) => c.type === "feat" && !c.breaking],
  ["Fixes", (c) => c.type === "fix" && !c.breaking],
  ["Security", (c) => c.type === "sec" || c.scope === "security"],
  ["Other changes", (c) => !c.breaking && !["feat", "fix", "sec"].includes(c.type) && c.scope !== "security"],
];

export function releaseNotes(version) {
  const commits = commitsSince(lastTag());
  const lines = [`## Recallo ${version}`, ""];
  for (const [title, test] of SECTIONS) {
    const hits = commits.filter(test);
    if (!hits.length) continue;
    lines.push(`### ${title}`, ...hits.map((c) => `- ${c.scope ? `**${c.scope}:** ` : ""}${c.text} (${c.hash})`), "");
  }
  lines.push(
    "### Installation",
    "Download `Recallo-Setup-" + version + ".exe` and run it. The installer is **not code-signed**, so Windows SmartScreen",
    "or antivirus software may warn you. Verify the file with `SHA256SUMS.txt` before running it.",
    "",
    "_This software was generated with AI assistance. See the README for details._",
  );
  return lines.join("\n");
}

const [cmd, arg] = process.argv.slice(2);
if (cmd === "next") console.log(nextVersion());
else if (cmd === "notes") console.log(releaseNotes(arg ?? nextVersion()));
