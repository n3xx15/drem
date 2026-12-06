// Static checks without extra dependencies: syntax of every module and the deck JSON files.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { execFileSync } from "node:child_process";

const roots = ["electron", "src", "scripts", "tests"];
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
console.log(`✓ ${files.length} modules and ${jsonCount} JSON files checked`);
