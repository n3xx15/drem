// Static checks without extra dependencies: syntax of every module and the deck JSON files.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { execFileSync } from "node:child_process";

const roots = ["electron", "src", "mcp", "scripts", "tests"];
const files = [];
const walk = (dir) => {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p);
    else if (/\.(m?js|cjs)$/.test(name)) files.push(p);
  }
};
roots.forEach(walk);
for (const f of files) execFileSync(process.execPath, ["--check", f], { stdio: "inherit" });

let jsonCount = 0;
for (const dir of ["examples", "schema"]) {
  for (const name of readdirSync(dir).filter((n) => n.endsWith(".json"))) {
    JSON.parse(readFileSync(join(dir, name), "utf8"));
    jsonCount++;
  }
}
const forbidden = files.filter((f) => /\beval\(|new Function\(/.test(readFileSync(f, "utf8")));
if (forbidden.length) throw new Error(`Dynamic code execution found in: ${forbidden.join(", ")}`);

// The translation function is imported as `t`; a local variable of the same name silently breaks it.
const importsT = /import\s*\{[^}]*\bt\b[^}]*\}\s*from\s*"[^"]*i18n\.js"/;
const shadowsT = /\b(?:const|let|var)\s+t\b|\(\s*t\s*[,)]|[,(]\s*t\s*\)\s*=>|\bt\s*=>/;
const shadowing = files.filter((f) => { const src = readFileSync(f, "utf8"); return importsT.test(src) && shadowsT.test(src); });
if (shadowing.length) throw new Error(`Local variable "t" shadows the translation function in: ${shadowing.join(", ")}`);
console.log(`✓ ${files.length} modules and ${jsonCount} JSON files checked`);
