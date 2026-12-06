// Compiles the Windows installer from dist/win-unpacked with NSIS (makensis must be on PATH).
import { execFileSync } from "node:child_process";
import { readFileSync, rmSync } from "node:fs";

const { version } = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
rmSync(new URL("../dist/win-unpacked/resources/app-update.yml", import.meta.url), { force: true });
const numeric = version.replace(/-.*$/, "");
execFileSync("makensis", ["-V2", `-DVERSION=${version}`, `-DNUMERIC_VERSION=${numeric}`, "installer/installer.nsi"], { stdio: "inherit" });
