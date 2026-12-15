# CLAUDE.md

This file provides guidance to Claude Code when working in this repository. See [AGENTS.md](AGENTS.md) for the complete repository reference.

## Quick Context

- **Product:** Answer Agent — Chrome MV3 extension (WXT + Preact + TypeScript + Tailwind CSS v4 + Zod).
- **Primary Flow:** `entrypoints/content.ts` (Shadow DOM UI + DOM scanner/autofill) <-> `entrypoints/background.ts` (port `answer-agent-main`, Fast Path vs `runLearnLoop`, IndexedDB skills & cache, media resolution).
- **Transports:** `ApiTransport` (`src/transport/api.ts`, stable) and `WebChatTransport` (`src/transport/webchat.ts`, **in development**).

## Verification Commands

```bash
pnpm compile   # tsc --noEmit
pnpm test      # vitest run
pnpm build     # wxt build
```

## Key Constraints

- Preserve `px`-based Tailwind v4 Shadow DOM tokens and `:host` variable defaults in `src/ui/tailwind.css` (see `docs/DECISIONS.md`).
- Never leak `apiKey` to content scripts (`getSafePublicSettings` in `src/storage/settings.ts`).
- Keep per-host and global data clearing consistent in `src/storage/clearData.ts` and `src/storage/db.ts`.
- Keep extension UI strings in Indonesian and repository documentation in English.
- Never bypass logins, rate limits, or CAPTCHAs.
