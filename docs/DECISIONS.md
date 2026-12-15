# Architecture & Design Decisions

## 1. Tailwind CSS v4 inside Shadow DOM
- **Context**: Tailwind v4 relies on `@property --tw-*` rules for initial values of utilities like `shadow-*`, `border`, `ring-*`, `translate-*`, and `scale-*`, and uses `rem` units by default for `--spacing` and typography. Inside a Shadow Root (`createShadowRootUi` with `cssInjectionMode: 'ui'`), `@property` declarations are ignored by browsers, and `rem` still resolves against the host document's `html` `font-size`.
- **Decision**: Keep Tailwind v4 (`@tailwindcss/vite`) and configure `src/ui/tailwind.css` with:
  1. `@theme` overrides using `px` (`--spacing: 4px`, `--text-*`, `--radius-*`) so host page `rem` scaling cannot distort the floating panel.
  2. `@layer base { :host { ... } }` defining default `--tw-*` custom properties so `border`, `shadow`, `ring`, `translate`, and `scale` work inside Shadow DOM without relying on `@property`.
- **Consequence**: No custom CSS files outside `src/ui/tailwind.css` are needed, and Shadow DOM rendering stays isolated from host styles.

## 2. State Persistence in MV3 Service Worker
- **Decision**: Agent loop state and active session nonces are stored in `chrome.storage.session` (with `chrome.runtime` ports kept open during active loops) rather than in-memory globals, so Chrome terminating an idle service worker does not lose state.
- **Consequence**: Settings and API keys stay in `chrome.storage.local` (background/options/popup only, never sent to page content scripts), while skills and answer caches live in IndexedDB.
