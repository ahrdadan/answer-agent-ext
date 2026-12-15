# AGENTS.md

Instructions and repository context for AI coding agents working on **Answer Agent**.

## Project Overview

**Answer Agent** is a Chrome Manifest V3 extension built with **WXT**, **Preact**, **TypeScript**, **Zod**, and **Tailwind CSS v4**.
It scans quiz/question pages, learns DOM structures through a nonce-secured LLM agent loop (**Learn Loop**), stores reusable site **Skills** and hashed answer caches in IndexedDB (`answer-agent-db`), and answers repeat visits via **Fast Path** with verified autofill and an isolated Shadow DOM floating panel.

### Transport Status
- **`ApiTransport` (`src/transport/api.ts`)**: Primary, stable OpenAI-compatible `/chat/completions` client with SSE streaming and vision (`image_url`) support.
- **`WebChatTransport` (`src/transport/webchat.ts`)**: **In Development (Experimental)**. Drives live browser tabs (`chatgpt.com`, `claude.ai`, `gemini.google.com`, `chat.deepseek.com`, `perplexity.ai`, `grok.com`) via DOM selectors in `src/transport/adapters/config.ts`.

## Repository Map

- `entrypoints/background.ts` — MV3 service worker orchestrating `answer-agent-main` ports, Fast Path vs Learn Loop, media tools, and skill/cache lookup.
- `entrypoints/content.ts` — Top-frame content script mounting `FloatingPanel` inside Shadow DOM (`createShadowRootUi`), computing fingerprints, capturing clean DOM snapshots, running autofill, and watching SPA navigation.
- `entrypoints/popup/` & `entrypoints/options/` — Extension UI sharing `src/ui/SettingsSections.tsx` and `src/ui/useSettingsState.ts`.
- `entrypoints/chat-*.content.ts` — Provider-specific WebChat adapter scripts (`src/transport/adapters/contentBridge.ts`).
- `src/agent/` — `loop.ts` (`runLearnLoop`, `runFastPathAnswer`) and `prompts.ts`.
- `src/protocol/` — Nonce-scoped tool protocol (`<start_tools_{nonce}>...</end_tools_{nonce}>`), `ActionCallSchema` (`schemas.ts`), `jsonrepair` parser (`parser.ts`), and tool declarations (`tools.ts`).
- `src/scanner/` — `fingerprint.ts`, `snapshot.ts`, `extract.ts`, `media.ts`, `mediaPipeline.ts`, `navigation.ts`.
- `src/skills/` — `schema.ts`, `executor.ts`, `validator.ts`.
- `src/storage/` — `db.ts` (IndexedDB `skills` & `answer_cache`), `settings.ts` (`chrome.storage.local`), `session.ts` (`chrome.storage.session`), `clearData.ts` (2-mode site/global clear data).
- `src/fill/` — `autofill.ts` (radio/checkbox click + verification, native setter, `contenteditable`, next button).
- `src/ui/` — `FloatingPanel.tsx`, `SettingsSections.tsx`, `useSettingsState.ts`, `tailwind.css`.
- `tests/` — Vitest + jsdom unit and UI test suites.
- `.github/workflows/` — GitHub Actions CI (`ci.yml`) and Release (`release.yml`) workflows building downloadable `.zip` and `.crx` bundles.
- `docs/` — Modular documentation (`ARCHITECTURE.md`, `USER_GUIDE.md`, `WEBCHAT_ADAPTERS.md`, `DEVELOPMENT.md`, `DECISIONS.md`).

## Essential Commands

```bash
pnpm install        # Install dependencies & run wxt prepare
pnpm compile        # Type-check with tsc --noEmit
pnpm test           # Run all Vitest suites once (vitest run)
pnpm build          # Build production Chrome MV3 bundle (.output/chrome-mv3)
pnpm dev            # Start WXT dev server with HMR
```

Always run `pnpm compile`, `pnpm test`, and `pnpm build` after making code changes.

## Critical Architectural Invariants

1. **Tailwind v4 inside Shadow DOM (`src/ui/tailwind.css`)**:
   - Host page `rem` scaling and browser `@property` limitations inside Shadow Roots are handled via `px`-based `@theme` tokens and `@layer base { :host { ... } }` defaults. Do not break these or introduce external CSS files that bypass `cssInjectionMode: 'ui'`.
2. **Secret & Privacy Boundaries**:
   - `apiKey` is stored only in `chrome.storage.local` (`answer_agent_settings`). Never send `apiKey` to page content scripts; always strip it via `getSafePublicSettings` (`src/storage/settings.ts`).
   - `getCleanDomSnapshot` (`src/scanner/snapshot.ts`) must continue stripping `<script>`, `<style>`, `<iframe>`, password inputs, and payment autocomplete fields (`cc-`, `card-`, `cvv`, `cvc`).
   - WebChat debug dumps (`src/transport/adapters/debugDump.ts`) must keep redacting conversation text, emails, and URL IDs.
3. **MV3 Service Worker Lifecycle**:
   - Do not rely on mutable in-memory globals across requests; active session state belongs in `chrome.storage.session` (`src/storage/session.ts`) and IndexedDB / `chrome.storage.local`.
4. **UI Language & Inline Confirmation**:
   - Extension UI labels (`FloatingPanel.tsx`, `SettingsSections.tsx`, `popup`, `options`) are written in Indonesian. Documentation (`README.md`, `docs/`, `AGENTS.md`) is written in English.
   - Avoid `window.confirm()` / `window.alert()` inside extension popups (they can close the popup prematurely); use inline 2-step confirmations.
5. **No Anti-Bot / Auth Bypass**:
   - Never implement CAPTCHA solving, anti-bot evasion, or authentication bypasses. Report login/CAPTCHA indicators to the user.
6. **Git Object Format**:
   - This repository uses **SHA-256** (`object-format=sha256`) to match the GitHub remote (`https://github.com/ahrdadan/answer-agent-ext.git`).
