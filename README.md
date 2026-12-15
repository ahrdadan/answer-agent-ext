<div align="center">
  <img src="public/icon/128.png" alt="Answer Agent Logo" width="84" height="84" />
  <h1>Answer Agent</h1>
  <p>
    <strong>Chrome Manifest V3 Extension</strong> that inspects quiz and exam pages, learns site DOM structures autonomously, caches reusable skills, and delivers answers via an isolated Shadow DOM panel and verified autofill.
  </p>

  <p>
    <img src="https://img.shields.io/badge/Manifest-V3-4285F4?style=flat-square&logo=googlechrome&logoColor=white" alt="Chrome MV3" />
    <img src="https://img.shields.io/badge/Built%20with-WXT-0F172A?style=flat-square" alt="WXT" />
    <img src="https://img.shields.io/badge/TypeScript-5.9-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript" />
    <img src="https://img.shields.io/badge/UI-Preact%20%2B%20Tailwind%20v4-38BDF8?style=flat-square" alt="Preact + Tailwind v4" />
    <img src="https://img.shields.io/badge/WebChat%20Mode-In%20Development-F59E0B?style=flat-square" alt="WebChat In Development" />
    <a href="https://github.com/ahrdadan/answer-agent-ext/actions/workflows/ci.yml"><img src="https://github.com/ahrdadan/answer-agent-ext/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
    <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-10B981?style=flat-square" alt="MIT License" /></a>
  </p>
</div>

---

> [!IMPORTANT]
> **Transport Status Notice:**
> - **API Mode (OpenAI-compatible)** is **ready for daily use** with streaming responses, tool calling, and vision support.
> - **WebChat Mode (`chatgpt.com`, `claude.ai`, `gemini.google.com`, `chat.deepseek.com`, `perplexity.ai`, `grok.com`) is currently under active development (experimental).** Because it drives live third-party web UIs via DOM selectors, provider layout updates can affect reliability. Use **API Mode** for stable operation.

---

## Overview

**Answer Agent** combines a resilient DOM scanner, a nonce-secured LLM agent loop, and deterministic site skills to handle diverse quiz interfaces without hardcoding every website upfront:

1. **First visit (Learn Loop):** The extension captures a sanitized DOM snapshot (stripping scripts, iframes, and sensitive password/payment fields), lets the LLM inspect and validate CSS selectors via `test_selectors`, optionally saves a reusable **Skill** in IndexedDB, and returns a structured answer.
2. **Repeat visits (Fast Path):** When a page matches a saved template fingerprint (`host + pathPattern + DOM structure signature`), Answer Agent extracts the question locally without re-learning the layout and resolves cached or freshly queried answers right away.
3. **Isolated Floating UI:** Rendered inside a Shadow DOM (`createShadowRootUi`) with `px`-based Tailwind CSS v4 tokens so host page stylesheets and `rem` scaling never distort the panel.

## Key Features

- **Autonomous Learn Loop & Fast Path Skills:** Learns page selectors once, validates extractions deterministically with Zod schemas, and stores reusable skills locally in IndexedDB (`answer-agent-db`) with JSON import/export.
- **Supported Question Types:** `single_choice`, `multi_choice`, `short_text`, `essay`, and `image_based`.
- **Media & Vision Pipeline:** Resolves `<img>` / CSS background images, or falls back to cropped element/viewport screenshots (`captureTabDataUrl` + `cropDataUrl`) when vision is enabled.
- **Verified Autofill & Highlighting:** Supports native `input`/`textarea` value setters, `contenteditable` injection, option click verification, and configurable per-site output preferences (`highlightAnswer`, `autoClickAnswer`, `showAnswerText`).
- **Manual & Auto-Next Modes:** Solve one question on demand or run a continuous auto-next loop across multi-page quizzes.
- **Shadow DOM Floating Panel:** Draggable, minimizable FAB and expanded panel with live streaming output, answer confidence, copy button, and built-in Debug Console.
- **2-Mode Clear Data (Per-Site & Global):** Selectively clear learned skills, cached answers, and site profiles for a single host or globally (with optional full Factory Reset) via an inline 2-step confirmation flow.
- **Privacy & Safety First:** API keys live strictly in `chrome.storage.local` (stripped by `getSafePublicSettings` before messaging content scripts), sensitive inputs are excluded from DOM snapshots, and CAPTCHA/login gates are never bypassed.

## Transport Modes

| Transport | Status | Streaming | Vision / Images | Notes |
| :--- | :--- | :---: | :---: | :--- |
| **API (OpenAI-compatible)** | **Stable / Recommended** | Yes (SSE) | Yes (`image_url`) | Works with OpenAI or any OpenAI-compatible `/chat/completions` endpoint. |
| **WebChat (DOM Adapters)** | **In Development** | Partial / Polling | Experimental (`paste`/`drop`) | Targets ChatGPT, Claude, Gemini, DeepSeek, Perplexity, and Grok tabs; includes built-in Debug Dump & Self-Test tools. |

## Architecture at a Glance

```mermaid
flowchart LR
  Page["Quiz Page (DOM)"] --> Content["Content Script\n(entrypoints/content.ts)"]
  Content --> FP["Template Fingerprint\n+ Clean Snapshot"]
  FP --> BG["Background Service Worker\n(entrypoints/background.ts)"]
  BG --> Match{"Skill Match\nin IndexedDB?"}
  Match -- Yes --> Fast["Fast Path\n(Local Extract + Cache Check)"]
  Match -- No --> Learn["Learn Loop\n(Nonce Tool Protocol)"]
  Fast --> Transport["ChatTransport\n(API / WebChat [Dev])"]
  Learn --> Transport
  Transport --> Result["AnswerPayload\n(Zod Validated)"]
  Result --> Content
  Content --> UI["Floating Panel\n(Shadow DOM) + Autofill"]
```

For full technical details, see [Architecture Documentation](docs/ARCHITECTURE.md).

## Quick Start

### Option 1: Download Pre-Built Bundle (CI/CD)

You can download ready-to-install `.zip` and `.crx` packages without building locally:

1. **From GitHub Releases (Recommended):** Go to [Releases](https://github.com/ahrdadan/answer-agent-ext/releases) and download `answer-agent-<version>-chrome.zip` or `answer-agent-<version>-chrome.crx`.
2. **From GitHub Actions (Latest `main` build):** Open the [CI workflow](https://github.com/ahrdadan/answer-agent-ext/actions/workflows/ci.yml), click the latest successful run, and download the **`answer-agent-packages`** artifact (contains Chrome `.zip`, Chrome `.crx`, Firefox `.zip`, and `SHA256SUMS.txt`) or **`answer-agent-chrome-mv3-unpacked`**.

To install the `.zip` in Chrome: unzip it, open `chrome://extensions`, enable **Developer mode**, click **Load unpacked**, and select the extracted folder.

### Option 2: Build from Source

#### Prerequisites

- **Node.js** 18+ (recommended: 20+)
- **pnpm**
- **Google Chrome** (or Chromium-based browser)

#### 1. Install & Build

```bash
pnpm install
pnpm build
```

#### 2. Load into Chrome

1. Open `chrome://extensions`
2. Enable **Developer mode**
3. Click **Load unpacked** and select `.output/chrome-mv3`

### 3. Configure a Provider

1. Click the **Answer Agent** extension icon (or open **Options**).
2. Keep **API (OpenAI-compatible)** selected (recommended while **WebChat** is in development).
3. Enter your `Base URL`, `Model`, and `API Key`, then save.
4. Visit any quiz/question page and click the floating **Sparkles** button to scan and answer.

## Available Scripts

| Command | Description |
| :--- | :--- |
| `pnpm dev` | Start WXT development server with HMR for Chrome |
| `pnpm dev:firefox` | Start WXT development server for Firefox |
| `pnpm build` | Build production Chrome MV3 bundle into `.output/chrome-mv3` |
| `pnpm build:firefox` | Build production Firefox bundle |
| `pnpm zip` | Package Chrome extension zip archive |
| `pnpm zip:firefox` | Package Firefox extension zip archive |
| `pnpm compile` | Run TypeScript type checking (`tsc --noEmit`) |
| `pnpm test` | Run Vitest unit & UI test suite (`vitest run`) |
| `pnpm test:watch` | Run Vitest in watch mode |

## Documentation

- [User Guide](docs/USER_GUIDE.md) — Installation, transport setup, floating panel controls, site profiles, and skill management.
- [Architecture](docs/ARCHITECTURE.md) — End-to-end data flow, Learn Loop protocol, scanner, media pipeline, autofill, and storage design.
- [WebChat Adapters (In Development)](docs/WEBCHAT_ADAPTERS.md) — Current status, selector configuration (`WEBCHAT_ADAPTERS`), Debug Dump, and Self-Test tooling.
- [Development Guide](docs/DEVELOPMENT.md) — Repository layout, tech stack, testing guidelines, and contribution workflow.
- [Architecture & Design Decisions](docs/DECISIONS.md) — Key engineering decisions (Tailwind v4 in Shadow DOM, MV3 state persistence).
- [Agent & LLM Context](AGENTS.md) — Instructions and architecture map for AI coding agents (see also [CLAUDE.md](CLAUDE.md), [Copilot Instructions](.github/copilot-instructions.md), and [llms.txt](llms.txt)).

## Limitations

- **WebChat Adapters (In Development):** Relies on DOM selectors for `chatgpt.com`, `claude.ai`, `gemini.google.com`, `chat.deepseek.com`, `perplexity.ai`, and `grok.com`. Experimental image upload via `paste`/`drop` may fail on some providers.
- **Cross-Origin Editors:** Some third-party rich text editors embedded inside cross-origin iframes block synthetic input events; when verification fails, the panel flags it and offers one-click **Copy**.
- **Auth & Anti-Bot Gates:** Answer Agent does not bypass logins, rate limits, or CAPTCHAs; if detected, execution pauses and reports the status to the user.

## License

This project is licensed under the [MIT License](LICENSE).
