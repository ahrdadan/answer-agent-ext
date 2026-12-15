# Development Guide

This guide covers the project structure, local development workflow, testing setup, and conventions for **Answer Agent**.

---

## Tech Stack

- **Extension Framework:** [WXT](https://wxt.dev/) (`^0.21.3`) — Manifest V3 build & HMR
- **UI:** [Preact](https://preactjs.com/) (`^11.3.0`) + `lucide-preact`
- **Styling:** [Tailwind CSS v4](https://tailwindcss.com/) (`@tailwindcss/vite`) with `px`-based Shadow DOM tokens (`src/ui/tailwind.css`)
- **Validation & Repair:** [Zod](https://zod.dev/) (`^4.6.7`) & [`jsonrepair`](https://github.com/josdejong/jsonrepair) (`^3.15.0`)
- **Testing:** [Vitest](https://vitest.dev/) (`^5.1.2`) + `jsdom`
- **Language:** TypeScript (`^5.9.3`, strict `tsc --noEmit`)

---

## Project Structure

```text
.
├── docs/                           # Architecture, guides, and engineering decisions
├── entrypoints/                    # WXT extension entrypoints
│   ├── background.ts               # MV3 service worker orchestrator
│   ├── content.ts                  # Top-frame quiz scanner & Shadow DOM panel host
│   ├── chat-*.content.ts           # WebChat provider content scripts (In Development)
│   ├── options/                    # Full-page extension settings
│   └── popup/                      # Browser action popup settings
├── public/icon/                    # Extension icons (16, 32, 48, 96, 128 px)
├── src/
│   ├── agent/                      # Learn Loop, Fast Path, and system prompts
│   ├── background/                 # Tab screenshot capture, cropping, and image fetching
│   ├── fill/                       # Autofill & highlight actions + verification
│   ├── protocol/                   # Nonce tool-block parser, schemas, and definitions
│   ├── scanner/                    # DOM extraction, fingerprinting, snapshot, media, SPA nav
│   ├── shared/                     # Shared types and deterministic string hashing
│   ├── skills/                     # Skill schema, matcher/executor, and validator
│   ├── storage/                    # IndexedDB (skills/cache), chrome.storage.local, session, clearData
│   ├── transport/                  # ChatTransport interface, ApiTransport, WebChatTransport
│   │   └── adapters/               # WebChat selector config, runner, bridge, dump, selfTest
│   └── ui/                         # FloatingPanel, SettingsSections, useSettingsState, CSS
├── tests/                          # Vitest unit/UI tests & HTML fixtures
├── package.json
├── tsconfig.json
├── vitest.config.ts
└── wxt.config.ts
```

---

## Local Development

### Install Dependencies

```bash
pnpm install
```

### Run Dev Server (HMR)

```bash
# Chrome MV3
pnpm dev

# Firefox (experimental)
pnpm dev:firefox
```

WXT writes unpacked development builds to `.output/chrome-mv3-dev` (or `.output/chrome-mv3` for `pnpm build`).

### Production Build & Packaging

```bash
# Type-check + production bundle
pnpm compile
pnpm build

# Create distributable zip archive
pnpm zip
```

---

## CI/CD & Release Packaging

Two GitHub Actions workflows live in `.github/workflows/`:

- **`.github/workflows/ci.yml`** (runs on `push` to `main`, `pull_request`, and `workflow_dispatch`):
  - Runs `pnpm compile`, `pnpm test`, `pnpm zip`, `pnpm zip:firefox`, and packages `.output/chrome-mv3` into `.crx` via `pnpm dlx crx3`.
  - Uploads **`answer-agent-packages`** (`answer-agent-<version>-chrome.zip`, `answer-agent-<version>-chrome.crx`, `answer-agent-<version>-firefox.zip`, and `SHA256SUMS.txt`) and **`answer-agent-chrome-mv3-unpacked`** as downloadable workflow artifacts.
- **`.github/workflows/release.yml`** (runs on `push` to `main`, `v*` tags, and `workflow_dispatch`):
  - Runs the same verification and packaging pipeline and automatically publishes a GitHub Release (`v<version>` when a new version/tag is released, or updates the rolling `dev-latest` prerelease on subsequent `main` pushes) with downloadable `.zip`, `.crx`, and `SHA256SUMS.txt` assets.
- **Stable Extension ID for `.crx`:** Add an optional `CRX_PRIVATE_KEY` repository secret (PEM-formatted RSA key) in GitHub Settings; if omitted, CI generates an ephemeral key for packaging and deletes it immediately after building the `.crx`.

---

## Testing

All tests run under Vitest with `jsdom`:

```bash
# Run full test suite once
pnpm test

# Watch mode
pnpm test:watch
```

### Current Test Suites (`tests/`)

| Test File | Coverage Area |
| :--- | :--- |
| `tests/autofill.test.ts` | Radio/checkbox selection, native input/textarea setters, `contenteditable`, Next button |
| `tests/clear_data.test.tsx` | 2-mode (per-site & global) clear data logic, selective categories, and 2-step UI confirmation |
| `tests/debug_dump.test.ts` | Redacted WebChat debug dumps, schema validation, and adapter self-test steps |
| `tests/media.test.ts` | Image/SVG/canvas detection and media strategy fallback resolution |
| `tests/protocol_agent.test.ts` | Nonce tool parsing, `jsonrepair`, Learn Loop iterations, and `save_skill` validation |
| `tests/scanner.test.ts` | Template fingerprinting, clean DOM sanitization, and selector extraction |
| `tests/self_healing.test.ts` | Skill matching and Learn Loop fallback when selectors fail |
| `tests/ui.test.tsx` | `FloatingPanel` rendering, FAB/dock toggle, streaming state, and Debug Console |
| `tests/webchat.test.ts` | WebChat adapter precondition checks, streaming detection, and response extraction |

---

## Conventions & Guidelines

- **Shadow DOM Styling:** Keep Tailwind v4 overrides inside `src/ui/tailwind.css` using `px` units and `:host` custom property defaults (see [DECISIONS.md](DECISIONS.md)).
- **Secret Isolation:** Never pass `apiKey` to page content scripts. Always use `getSafePublicSettings` (`src/storage/settings.ts`) when sending settings over `chrome.runtime` messages.
- **No Anti-Bot Bypass:** Do not add logic that solves or circumvents CAPTCHAs, login gates, or rate limits.
- **Pre-Commit Checks:** Always verify `pnpm compile`, `pnpm test`, and `pnpm build` pass before committing changes.
