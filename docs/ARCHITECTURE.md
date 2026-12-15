# Architecture Overview

This document describes the internal architecture of **Answer Agent**, a Chrome Manifest V3 extension built with WXT, Preact, TypeScript, Zod, and Tailwind CSS v4.

## High-Level Components

Answer Agent splits responsibilities cleanly across four execution contexts:

1. **Quiz Page Content Script (`entrypoints/content.ts`)**
   - Runs in the top frame (`window === window.top`) across `<all_urls>`.
   - Mounts the isolated Shadow DOM UI (`src/ui/FloatingPanel.tsx`) using WXT `createShadowRootUi` with `cssInjectionMode: 'ui'`.
   - Computes template fingerprints, extracts clean DOM snapshots, executes selector-based extractions, performs answer highlighting/autofill, and watches SPA route/DOM mutations (`src/scanner/navigation.ts`).
2. **Background Service Worker (`entrypoints/background.ts`)**
   - Central orchestrator receiving long-lived `chrome.runtime.connect` ports named `answer-agent-main`.
   - Reads settings and API keys locally (`chrome.storage.local`), queries IndexedDB (`answer-agent-db`) for skills and answer caches, runs either **Fast Path** or **Learn Loop**, resolves media/screenshots, and streams status/logs back to the content script.
3. **Extension UI Pages (`entrypoints/popup/`, `entrypoints/options/`)**
   - Shared Preact views (`src/ui/SettingsSections.tsx`, `src/ui/useSettingsState.ts`) allowing users to configure transports, output defaults, excluded hosts, saved skills, and developer adapter diagnostics.
4. **WebChat Provider Content Scripts (`entrypoints/chat-*.content.ts`) *(In Development)***
   - Dedicated content scripts injected into supported AI chat domains (`chatgpt.com`, `claude.ai`, `gemini.google.com`, `chat.deepseek.com`, `perplexity.ai`, `grok.com`) via `src/transport/adapters/contentBridge.ts`.

---

## Execution Flow: Fast Path vs. Learn Loop

```mermaid
flowchart TD
  Start([User clicks Sparkles / AutoScan triggers]) --> FP[Compute TemplateFingerprint\nhost + pathPattern + DOM signature]
  FP --> Snapshot[Capture Clean DOM Snapshot]
  Snapshot --> Connect[Open Port 'answer-agent-main'\nto Background]
  Connect --> Match{matchSkill in\nIndexedDB?}

  Match -- Found --> Extract[TOOL_EXTRACT_SKILL\nRun skill selectors on page]
  Extract --> Valid{Extraction valid?}
  Valid -- Yes --> Cache{getCachedAnswer\nby question+options hash?}
  Cache -- Hit --> Done([Return cached AnswerPayload])
  Cache -- Miss --> MediaFast[resolveQuestionMedia]
  MediaFast --> FastLLM[runFastPathAnswer\nSingle prompt -> JSON]
  FastLLM --> SaveCache[setCachedAnswer + update skill stats]
  SaveCache --> Done

  Valid -- No / Self-heal --> Learn
  Match -- Not Found --> Learn[runLearnLoop\nNonce-scoped tool protocol]
  Learn --> Iter[Iterate: get_dom_snapshot /\ntest_selectors / media / save_skill / answer]
  Iter --> Done
```

### 1. Template Fingerprinting (`src/scanner/fingerprint.ts`)
- `normalizePathPattern(pathname)` replaces numeric IDs, UUIDs, and long tokens (`>= 20` chars) with `:id` so paginated or per-question URLs share one template pattern.
- `serializeDomStructure(root)` walks up to `250` elements (depth `<= 10`), recording tag names plus `role`, `type`, and `contenteditable` attributes while ignoring text content and ephemeral classes.
- `computeTemplateFingerprint(url, root)` hashes the serialized structure into `skillId = "${host}|${pathPattern}|${signature}"`.

### 2. Clean DOM Snapshots (`src/scanner/snapshot.ts`)
- `getCleanDomSnapshot(doc, options)` clones the target subtree, removes `SCRIPT`, `STYLE`, `NOSCRIPT`, `TEMPLATE`, `IFRAME`, and sensitive inputs (`type="password"`, payment autocomplete prefixes `cc-`, `card-`, `cvv`, `cvc`, or `password`/`card`/`cvv` names).
- Whitelists structural attributes (`id`, `class`, `role`, `name`, `type`, `value`, `placeholder`, `contenteditable`, `for`, `src`, `alt`, `href`, `disabled`, `checked`, `aria-*`), drops heuristic CSS-in-JS hashed class names, and caps output length (default `14,000` chars).

### 3. Learn Loop & Nonce Protocol (`src/agent/loop.ts`, `src/protocol/`)
- Generates a 12-hex-char session nonce (`generateSessionNonce()`).
- Requires the model to wrap every tool call in `<start_tools_{nonce}>...</end_tools_{nonce}>` (or direct JSON matching `ActionCallSchema` when using API mode).
- `parseToolBlock` extracts the **last** complete nonce block, strips Markdown code fences, repairs malformed JSON with `jsonrepair`, and validates against `ActionCallSchema` (`Zod`).
- Available actions (`src/protocol/schemas.ts`):
  - `get_dom_snapshot` — inspect full or scoped DOM subtree.
  - `test_selectors` — verify CSS selectors for `question`, `options`, `next`, `media`, and `type` against the live page.
  - `capture_screenshot` — capture tab or cropped element screenshot as a `Blob`.
  - `fetch_image` — fetch a question image URL in the background service worker.
  - `save_skill` — persist a validated `Skill` (guarded by deterministic `validateExtraction` on the last `test_selectors` result).
  - `answer` — emit the final `AnswerPayload` (`type`, `answer`, `answers`, `text`, `confidence`, `explanation`).
- Iteration limits: up to `6` iterations in API mode (`5` in WebChat mode), plus up to `4` format-correction retries that do not consume learning iterations.

### 4. Skill Execution & Self-Healing (`src/skills/`)
- `matchSkill(skills, fp)` checks for an exact `host + pathPattern + signature` match first, then falls back to `host + pathPattern` sorted by `success - fail`.
- If a matched skill fails validation on the current DOM (`executeSkillExtraction`), the background worker automatically falls back to `runLearnLoop` to re-learn and heal the skill.

### 5. Media & Vision Pipeline (`src/scanner/mediaPipeline.ts`, `src/background/mediaTools.ts`)
- Detects `<img>`, `<svg>`, `<canvas>`, and CSS `background-image` media or question text referencing visuals (`questionReferencesImage`).
- Resolves media in priority order: `image_src` -> `element_screenshot` (`captureTabDataUrl` + `cropDataUrl`) -> `full_screenshot`.
- Respects `supportsImages` (in API mode) and `experimentalImages` (in WebChat mode); if disabled, emits a warning and proceeds text-only.

### 6. Autofill & Output (`src/fill/autofill.ts`)
- **Choices (`single_choice` / `multi_choice`)**: matches options by label, 0/1-based index, or normalized text, clicks the option/input, and verifies selection state (`checked` or `aria-checked`).
- **Text (`short_text` / `essay`)**:
  - Standard `<input>` / `<textarea>`: uses native prototype value setter + dispatches `input` and `change` events.
  - `contenteditable`: tries `document.execCommand('insertText')`, simulated `ClipboardEvent('paste')`, and fallback `textContent` assignment, returning `verified` status.
- **Navigation**: `clickNextButton` clicks the matched next/submit selector during `auto` loop mode.

---

## Transport Abstraction (`src/transport/`)

Both transports implement `ChatTransport` (`src/transport/interface.ts`):

- **`ApiTransport` (`src/transport/api.ts`)**: Production-ready OpenAI-compatible client calling `POST {baseURL}/chat/completions` with SSE streaming (`stream: true`), conversation history map, multimodal `image_url` data URLs, and `AbortController` cancellation.
- **`WebChatTransport` (`src/transport/webchat.ts`)** *(In Development)*: Automates an open or newly created pinned provider tab via `chrome.tabs` + `chrome.runtime.connect` (`webchat-stream`), using DOM selectors defined in `src/transport/adapters/config.ts`.

---

## Storage & Security Boundaries

| Store | Location | Contents | Access |
| :--- | :--- | :--- | :--- |
| `chrome.storage.local` | `answer_agent_settings` | Transport config, **API key**, excluded hosts, site profiles, UI prefs | Background, Popup, Options only (API key stripped via `getSafePublicSettings` before reaching content scripts) |
| `chrome.storage.local` | `answer_agent_floating_ui` | Floating panel position & collapsed/hidden state | Content script |
| `chrome.storage.session` | `agent_session_{tabId}` | Active loop metadata across MV3 service worker sleep cycles | Background only |
| IndexedDB (`answer-agent-db`) | `skills`, `answer_cache` | Learned site `Skill` records and hashed `AnswerPayload` cache (tagged with optional `host` for per-site clearing) | Background (and Options/Popup via `db.ts` and `clearData.ts`) |
