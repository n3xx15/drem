# Security concept

This document describes how DREM protects its users and their data, which risks were considered and which controls are in place. It follows European regulation and widely used security practice. DREM was written entirely by an AI and has not been reviewed line by line by a human (see README); this concept is part of making that work reviewable by others.

## 1. Scope and principles

DREM is a single-user desktop application for Windows. It learns, stores and schedules flashcards **entirely on the local computer**.

| Principle | What it means for DREM |
|---|---|
| **Local only / offline by design** | No server, no cloud sync, no account, no telemetry, no auto-update, no crash reporting. The interface blocks all network requests; the only outgoing connection is the optional neural-voice download, started and confirmed by the user (§3.7). |
| **Privacy by design and by default** (GDPR Art. 25) | Only learning content, progress and settings are stored. No personal data is collected, profiled or transmitted. |
| **Data minimisation** (GDPR Art. 5(1)(c)) | Files contain what the user creates or imports, nothing else. Exports for sharing omit learning progress by default. |
| **Least privilege** | Sandboxed renderer without Node.js access, no OS permissions, per-user installation without administrator rights, minimal CI token permissions. |
| **Defence in depth** | Content-Security-Policy, network blocking, IPC sender checks, strict escaping and input validation each work independently. |
| **Secure by default** | All hardening is active in every build; there are no switches to weaken it. |

Explicitly **out of scope** by design: online administration, user management, remote content, plug-ins loaded at runtime. The optional Claude connector (section 3.6) is a separate program started by Claude Desktop, not a plug-in of the app.

## 2. Assets and threat model

**Assets:** the user's decks and learning progress (integrity and availability), the user's computer (no code execution through DREM), the installer (authenticity).

| # | Threat | Likely source | Main controls |
|---|---|---|---|
| T1 | Malicious deck file injects script/HTML (XSS) | Shared or AI-generated files | Escaping of all content, strict CSP without inline scripts, no `eval` |
| T2 | Deck file crashes or freezes the app, or overwrites data | Malformed/huge files | Size limit (20 MB), schema validation per card, errors reported not thrown, import never deletes cards |
| T3 | Renderer compromise escalates to the system | Any bug in UI code | Sandbox, context isolation, no Node.js in renderer, narrow preload API, IPC sender validation |
| T4 | Data exfiltration or tracking | Malicious code, third-party content | All network requests cancelled, no remote resources, permissions denied; speech output uses only voices with `localService` (an online voice would send card text to a provider) |
| T5 | Data loss or corruption | Crash during write, disk issues, faulty migration | Atomic writes with fsync, quarantine of damaged files, daily backups, pre-migration backups, no silent downgrade |
| T6 | Compromised dependency or build pipeline | Supply chain | Zero runtime dependencies, lockfile + `npm ci`, `npm audit` in CI, Dependabot, SBOM, least-privilege workflows |
| T7 | Tampered installer | Download from elsewhere | Releases only from this repository, SHA-256 checksums, SBOM |
| T8 | Local attacker with the user's rights | — | Out of scope (an attacker with user rights can read any user file). Data is not encrypted at rest; use Windows account protection / BitLocker. |
| T9 | Connector misused to change or destroy data (e.g. prompt injection through deck content Claude reads) | Instructions hidden in shared decks, model errors | Connector cannot write the library itself; every change goes through the inbox and the app's validation. Changes apply all-or-nothing, a backup is written before each change file, deletion is a separate tool marked destructive, Claude Desktop asks for tool approval, size and count limits |
| T10 | Unintended disclosure of learning content to an AI service | Connector use | Connector is optional and separately installed, each tool needs approval in Claude Desktop, documented data flow (3.6) |

## 3. Technical controls

### 3.1 Electron hardening

Implemented according to the [Electron security checklist](https://www.electronjs.org/docs/latest/tutorial/security):

- `contextIsolation: true`, `sandbox: true`, `nodeIntegration: false`, `webSecurity: true`; DevTools disabled in packaged builds.
- Content is served from a custom privileged scheme `app://drem/` instead of `file://`. The protocol handler only serves files inside the application folder; path traversal is rejected (403), unknown files return 404.
- Response headers: `Content-Security-Policy: default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'` and `X-Content-Type-Options: nosniff`.
- `window.open` and new windows are denied, navigation away from the app origin is prevented, `<webview>` is blocked, downloads are cancelled.
- All permission requests (camera, notifications, geolocation, …) are denied.
- **Electron fuses** (set at build time): `RunAsNode` off, `EnableNodeOptionsEnvironmentVariable` off, `EnableNodeCliInspectArguments` off, `OnlyLoadAppFromAsar` on, `EnableEmbeddedAsarIntegrityValidation` on, `EnableCookieEncryption` on, `GrantFileProtocolExtraPrivileges` off.
- Single-instance lock prevents two processes writing the same data file.

### 3.2 Network isolation

The default session cancels every `http://`, `https://`, `ws://`, `wss://` and `ftp://` request. The CSP additionally limits `connect-src` to the app itself. Chromium's spell-checker dictionary download (which bypasses `webRequest`) is disabled. There is no update check; updates are installed manually from GitHub releases. The main process makes outgoing requests only for the optional neural-voice download (§3.7).

### 3.3 IPC boundary

The preload script exposes a small API (`loadLibrary`, `saveLibrary`, `openFile`, `saveFile`, `info`, `openDataDir`, `openInbox`, `inbox.list/finish/onChanged` and `speech.status/install/uninstall/synthesize/onProgress`). Every IPC handler verifies that the sender frame belongs to `app://drem/`. File access is only possible through native open/save dialogs chosen by the user; the renderer never receives file system paths it can write to on its own. Saved library data is checked for the expected schema version before writing.

### 3.4 Input handling

- Imported files are decoded (UTF-8, legacy code pages) and parsed as data only. Every card is validated by its card type; invalid cards are reported with index and reason.
- All user and file content passes through a single escaping function before it reaches the DOM.
- No dynamic code execution: `eval`, `new Function` and inline scripts are not used; `npm run check` fails the build if they appear.
- Unknown fields from newer file versions are preserved but never interpreted.

### 3.5 Data integrity and availability

- Atomic save: write to `library.json.tmp`, `fsync`, rename.
- A damaged data file is copied to `library.json.damaged-<timestamp>` and the user is informed; nothing is overwritten.
- Daily backup (14 kept) and a backup before each schema migration in `%APPDATA%\Lernsystem\backups`.
- Migrations run step by step from the stored `schemaVersion`. Data written by a newer version is not loaded and never overwritten; the user is asked to update the app.
- Uninstalling keeps user data unless the user explicitly confirms deletion.

### 3.6 Claude connector

- **Separate and optional:** distributed as its own `.mcpb` file, installed by the user in Claude Desktop, which starts it as a child process and talks to it over stdio. It opens no port and makes no network requests.
- **Read-only library access:** `library.json` is parsed (and migrated in memory) but never written. The app remains the only writer, so atomic saves, backups and the single-instance lock stay effective.
- **Write path = inbox only:** new content is validated with the app's import code (`src/core/io/deckFile.js`), limited to 1000 cards per call, and written atomically (dot-prefixed temp file, then rename) as a standard deck file to `%APPDATA%\Lernsystem\inbox`.
- **Import in the app:** the main process lists only `*.json` files directly in the inbox, enforces the 20 MB import limit, and moves files only to `imported/` or `failed/` after re-checking the file name sent by the renderer. Deck files go through the same code as *Importieren*: cards are added or updated, never deleted; progress is kept. Imports wait while a study round is active.
- **Change files** (edit cards, set progress, delete cards, rename/move decks) are applied by `src/core/io/changes.js`: every operation is validated against the current library first and the file is applied completely or not at all. The main process writes `backups/library-before-changes-<time>.json` (last 20 kept) before the renderer applies one. The connector performs the same validation as a dry run before queueing.
- **Data flow to Anthropic:** tool results (deck names, cards, learning statistics) become part of the Claude conversation and are processed by Anthropic under its terms. This is documented for users (README, docs/CLAUDE_CONNECTOR.md); the app itself remains offline.
- **Supply chain:** the connector bundles the MCP TypeScript SDK and its validation libraries into one file with esbuild; their licenses are shipped in `THIRD_PARTY_LICENSES.txt`. The build starts the bundle and checks its tool list before packaging; a stdio round trip runs in the unit tests.


### 3.7 Neural voices (optional download)

- **Off until the user acts:** nothing is downloaded until the user clicks *Install* and confirms a dialog naming every host, the size and the model licence. There is no background or automatic download, and no update check afterwards.
- **Hosts:** files.pythonhosted.org (uv package manager, pinned version and SHA-256), github.com (Python build used by uv), pypi.org and download.pytorch.org (PyTorch CPU, NumPy), models.silero.ai (models). The app's own downloader only follows HTTPS redirects within files.pythonhosted.org and *.silero.ai. No user data is sent; the hosts see the IP address and a standard user agent (GDPR: legitimate interest of providing the requested function; mentioned in the privacy notes).
- **Isolation:** the downloads run in the main process (Node), not in the renderer, whose network block stays in place. Everything is installed into `%LOCALAPPDATA%\DREM\speech` (per user, no admin rights, nothing in PATH or the registry). The speech helper is started with a reduced environment, talks JSON lines over stdin/stdout, opens no port, and writes only into its cache folder.
- **Renderer boundary:** `speech:synthesize` accepts only text (≤ 600 characters), a supported language and a speaker name matching `^[a-z0-9_]{1,40}$`; the renderer receives WAV bytes and plays them as a `blob:` URL (`media-src blob:` in the CSP).
- **Residual risk:** model files are PyTorch packages (pickle-based) and are trusted as published by Silero over HTTPS; they have no published checksums. Python packages come from PyPI/PyTorch over HTTPS without hash pinning. A compromised upstream could execute code with user rights. Accepted for an opt-in feature; removal is one click.
## 4. Secure development and supply chain

| Control | Implementation |
|---|---|
| Dependencies | No runtime dependencies in the app. Build tools only: Electron, electron-builder, esbuild. The Claude connector bundles `@modelcontextprotocol/sdk` and `zod` (pinned versions). Vulnerable transitive packages are pinned via `overrides`. |
| Reproducible installs | `package-lock.json`, `npm ci` in CI. |
| Vulnerability scanning | `npm audit --audit-level=high` blocks CI; Dependabot updates npm packages and GitHub Actions weekly. |
| SBOM | CycloneDX SBOM (`sbom.cdx.json`) of the app attached to every release; the connector lists its bundled packages and licenses in `THIRD_PARTY_LICENSES.txt` inside the `.mcpb`. |
| Integrity of releases | `SHA256SUMS.txt` attached to every release. |
| CI permissions | Workflows default to `contents: read`; only the publishing jobs get `contents: write`. Checkout does not persist credentials. |
| Review | Changes reach `main` via pull request with passing checks. Recommended repository settings: protect `main`, require status checks, require pull requests. |
| Tests | Unit tests for scheduler, answer matching, import/export, migrations, folders and keyboard layouts. |

**Code signing:** releases are currently **not signed**. Windows SmartScreen and antivirus software may therefore warn. Verify downloads with `SHA256SUMS.txt`. Signing (e.g. with an OV/EV certificate or a signing service) is recommended before any wider distribution and can be added to the release workflow without code changes.

## 5. Standards and regulation

| Framework | Relevance and how DREM addresses it |
|---|---|
| **GDPR** (Regulation (EU) 2016/679) | No personal data is processed by the developer; all data stays under the user's control on the local device. Principles of Art. 5 (minimisation, integrity), Art. 25 (privacy by design/default) and Art. 32 (security of processing) are applied to the local data. No third-country transfer, no processors. |
| **Cyber Resilience Act** (Regulation (EU) 2024/2847) | Reporting obligations apply from 11 September 2026 and the main obligations from 11 December 2027 to products with digital elements placed on the EU market. Non-monetised free and open-source software is outside its scope; DREM is a private, non-commercial project. Its essential requirements are nevertheless used as guidance: secure by default, minimal attack surface, data integrity, no known exploitable vulnerabilities at release (audit gate), SBOM, documented vulnerability handling. A legal assessment is required before any commercial distribution. |
| **BSI** | Orientation on BSI IT-Grundschutz (module CON.8 *Software development*) and the BSI technical guideline on the secure software lifecycle (TR-03185). |
| **ENISA** | ENISA good practices on secure software development and supply-chain security (SBOM, dependency management). |
| **OWASP** | OWASP ASVS (input validation, output encoding, data protection, configuration) and the OWASP guidance for Electron applications. |
| **Accessibility** (EN 301 549 / WCAG 2.1) | Keyboard operability, visible focus, ARIA labels, sufficient contrast in light and dark themes, reduced-motion support. Not formally audited. |

## 6. Reporting a vulnerability

Please report security issues **privately** via GitHub's private vulnerability reporting (*Security → Report a vulnerability* in this repository). Do not open public issues for security problems.

Include affected version, steps to reproduce and impact. Target response times: acknowledgement within 7 days, assessment within 14 days, fix or mitigation for high-severity issues in the next release. Fixed vulnerabilities are listed in the release notes under *Security*.

## 7. Supported versions

Only the latest release receives security fixes. Update by installing the newest release over the existing installation; data is migrated automatically.
