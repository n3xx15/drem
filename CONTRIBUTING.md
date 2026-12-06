# Contributing

## Branches

| Branch | Purpose |
|---|---|
| `main` | Always releasable. Every merge creates a release. Protected: changes only via pull request with passing checks. |
| `feature/<topic>` | New functionality |
| `fix/<topic>` | Bug fixes |
| `docs/<topic>` | Documentation only |
| `chore/<topic>` | Build, CI, dependencies |

Keep branches short-lived; rebase on `main` before merging.

## Commit messages

[Conventional Commits](https://www.conventionalcommits.org/), English, imperative, short (≤ 72 characters in the subject):

```text
feat: add copy exercise to choice phases
fix: keep progress when re-importing cards
docs: describe bundle format
chore(deps): bump electron to 45.6.1
feat!: change deck file format to version 2

BREAKING CHANGE: older app versions cannot read version 2 files.
```

Use `sec:` or the scope `security` for security fixes so they appear in the release notes' *Security* section.

AI-assisted commits name the AI as co-author in a trailer, e.g.:

```text
Co-Authored-By: Claude <noreply@anthropic.com>
```

## Versioning

[Semantic Versioning](https://semver.org/), computed by `scripts/version.mjs` from the commits since the last `v*` tag:

- `type!:` or `BREAKING CHANGE` → **major**
- `feat:` → **minor**
- anything else → **patch**

The first release uses the version from `package.json`. Do not edit the version by hand.

## Continuous integration

| Trigger | Jobs |
|---|---|
| Push to any branch except `main`, pull request to `main` | static checks, unit tests, `npm audit --audit-level=high`, UI smoke test in Electron, Windows installer build (artifact) |
| Push to a branch | additionally a rolling pre-release `preview-<branch>` |
| Merge into `main` | checks, unit and UI tests, release `vX.Y.Z` with installer, `SHA256SUMS.txt`, CycloneDX SBOM and generated release notes |

## Code guidelines

- Keep `src/core` free of DOM, Electron and I/O; cover logic with tests in `tests/`.
- Readable names over comments. Comment only what a function does when it is not obvious, or why something non-obvious is necessary. No change logs in comments.
- Escape every user- or file-provided string with `esc()` before inserting it into HTML.
- No user-facing text in `src/core`; throw `AppError`/`CardError` with a code. UI text always goes through `t()` and is added to every catalog in `src/ui/locales` (the i18n test enforces this).
- No network access, remote resources, telemetry or dynamic code execution (see [SECURITY.md](SECURITY.md)).
- Data model changes need a migration step and a test.
- Runtime dependencies need a very good reason; prefer the platform.

## Local workflow

```bash
git switch -c feature/my-change
npm ci
npm start
npm run check && npm test
git commit -m "feat: …"
git push -u origin feature/my-change   # CI builds a preview installer
```
