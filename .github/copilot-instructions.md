# GitHub Copilot Instructions — Answer Agent

Follow these conventions when editing or generating code in this repository (see `AGENTS.md` and `docs/` for details):

- **Stack:** Chrome MV3 extension using WXT (`wxt.config.ts`), Preact (`preact/compat` aliased for React), TypeScript (`tsc --noEmit`), Tailwind CSS v4 (`@tailwindcss/vite`), Zod, `jsonrepair`, and Vitest (`jsdom`).
- **Shadow DOM UI:** `FloatingPanel` (`src/ui/FloatingPanel.tsx`) renders inside a Shadow Root via `createShadowRootUi` (`cssInjectionMode: 'ui'`). Keep Tailwind v4 overrides in `src/ui/tailwind.css` (`px` units and `:host` defaults).
- **Security:** Keep `apiKey` strictly in `chrome.storage.local` (background/options/popup). Never pass it to page content scripts (`getSafePublicSettings` in `src/storage/settings.ts`). Keep sensitive input stripping in `src/scanner/snapshot.ts` and redaction in `src/transport/adapters/debugDump.ts`.
- **Storage & Clear Data:** Skills and answer caches live in IndexedDB (`src/storage/db.ts`, `answer-agent-db`). Per-site and global clearing logic lives in `src/storage/clearData.ts`. Always use inline 2-step confirmations in Preact UI instead of `window.confirm`.
- **WebChat Adapters:** `src/transport/webchat.ts` and `src/transport/adapters/*` are currently **in development**. Keep selector changes centralized in `src/transport/adapters/config.ts`.
- **Verification:** Run `pnpm compile && pnpm test && pnpm build` after edits.
