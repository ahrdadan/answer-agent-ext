# WebChat Adapters *(In Development)*

> [!WARNING]
> **Status: Under Active Development (Experimental).**
> WebChat transport automates live consumer AI web apps through DOM selectors and synthetic input/click events. Because providers frequently update their DOM structure, CSS classes, or anti-bot protections, WebChat mode is **not yet guaranteed to be stable** across all providers. For production/daily usage, use **API Mode**.

---

## Supported Providers

All provider configurations live in [`src/transport/adapters/config.ts`](../src/transport/adapters/config.ts) inside `WEBCHAT_ADAPTERS`, paired with per-site content script entrypoints in `entrypoints/`:

| Provider ID | Label | Base URL | Content Script Entrypoint |
| :--- | :--- | :--- | :--- |
| `chatgpt` | ChatGPT | `https://chatgpt.com/` | `entrypoints/chat-chatgpt.content.ts` |
| `claude` | Claude | `https://claude.ai/new` | `entrypoints/chat-claude.content.ts` |
| `gemini` | Gemini | `https://gemini.google.com/app` | `entrypoints/chat-gemini.content.ts` |
| `deepseek` | DeepSeek | `https://chat.deepseek.com/` | `entrypoints/chat-deepseek.content.ts` |
| `perplexity` | Perplexity | `https://www.perplexity.ai/` | `entrypoints/chat-perplexity.content.ts` |
| `grok` | Grok | `https://grok.com/` | `entrypoints/chat-grok.content.ts` |

---

## How WebChat Transport Works

1. `WebChatTransport` (`src/transport/webchat.ts`) searches for an existing tab matching `urlMatch` or opens a pinned background tab to `baseUrl`.
2. It verifies the adapter script is active via `ADAPTER_PING` (and injects `content-scripts/chat-{provider}.js` via `chrome.scripting.executeScript` if needed).
3. It opens a `chrome.runtime.Port` (`webchat-stream`) to `src/transport/adapters/contentBridge.ts`.
4. The adapter runner (`src/transport/adapters/runner.ts`) executes:
   - `checkPreconditions`: checks `loginIndicators` (`NOT_LOGGED_IN`) and `captchaOrLimitIndicators` (`RATE_LIMIT_OR_CAPTCHA`).
   - Optionally clicks `newChat` when starting a fresh conversation.
   - Optionally attaches images via `paste` / `drop` simulation or `fileInput` (`experimentalImages`).
   - Fills the prompt (`setAdapterInputText`) using native value setters or `contenteditable` insertion (`execCommand('insertText')` / `beforeinput`).
   - Clicks `send` and polls/observes `stop` and `lastAssistantMessage` until streaming completes, then extracts text/code blocks.

---

## Updating Broken Selectors

If a provider updates its web interface and an adapter stops finding elements (`SELECTOR_MISMATCH`):

1. Open [`src/transport/adapters/config.ts`](../src/transport/adapters/config.ts).
2. Update the fallback selector arrays under `WEBCHAT_ADAPTERS[provider].selectors`:
   - `input` — composer `<textarea>` or `contenteditable` element
   - `send` — submit button
   - `stop` — stop-generation button (used to detect active streaming)
   - `attachButton` / `fileInput` — experimental media upload triggers
   - `messagesList` / `lastAssistantMessage` / `lastAssistantCode` — response extraction targets
   - `newChat` — new conversation button/link
   - `loginIndicators` / `captchaOrLimitIndicators` — manual intervention detectors
3. Verify changes with:
   ```bash
   pnpm compile
   pnpm test
   pnpm build
   ```

---

## Developer Diagnostics: Debug Dump & Self-Test

Answer Agent ships built-in diagnostics in **Popup -> Developer** and **Options -> Developer** (`DeveloperSection` in `src/ui/SettingsSections.tsx`):

1. Open a logged-in tab for one of the supported providers.
2. Open **Options** -> **Developer** and click **Cek Tab Provider** to confirm tab detection (`FIND_PROVIDER_TAB`).
3. **Debug Dump (`RUN_ADAPTER_DUMP`)**:
   - Implemented in [`src/transport/adapters/debugDump.ts`](../src/transport/adapters/debugDump.ts) and validated against [`src/transport/adapters/dumpSchema.ts`](../src/transport/adapters/dumpSchema.ts).
   - **Privacy redaction**: automatically masks conversation text (`«text:N chars»`), emails (`[email]`), input `value` attributes, and conversation IDs in URLs (`redactUrlForDump`) before previewing or exporting `adapter-dump-{provider}-{timestamp}.json`.
4. **Adapter Self-Test (`RUN_ADAPTER_SELF_TEST`)**:
   - Implemented in [`src/transport/adapters/selfTest.ts`](../src/transport/adapters/selfTest.ts).
   - Runs an end-to-end check against the live provider tab:
     `openNewChat` -> `fillInput` -> `clickSend` -> `detectStreamingStart` -> `detectStreamingEnd` -> `extractAssistantText` -> `extractCodeBlock` -> `parseProtocolBlock`.
   - Optionally tests attaching a synthetic 64x64 PNG (`createTestPngFile`) when **Uji upload gambar (PNG 64x64)** is checked.
5. **Console Logging**:
   - Enable **Aktifkan log debug ke console (`[AA:adapter]`)** to trace step-by-step adapter execution in the provider tab's DevTools console.
