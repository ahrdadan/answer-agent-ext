import { hashString, normalizeWhitespace } from '../shared/hash';

const NEXT_TEXT_RE = /^(next|lanjut|berikutnya|selanjutnya|continue|kirim|submit)$/i;

export interface NavigationWatcherOptions {
  doc: Document;
  win: Window;
  getContainer?: () => Element | null;
  getNextSelectors?: () => string[];
  getQuestionText?: () => string;
  debounceMs?: number;
  onQuestionChanged: (reason: 'mutation' | 'next_click' | 'spa_nav') => void;
}

export function findFallbackNextButtons(doc: Document): HTMLElement[] {
  const candidates = Array.from(
    doc.querySelectorAll<HTMLElement>('button, a[role="button"], input[type="button"], input[type="submit"]'),
  );
  return candidates.filter((el) => {
    const label = normalizeWhitespace(
      el.textContent || el.getAttribute('value') || el.getAttribute('aria-label') || '',
    );
    return NEXT_TEXT_RE.test(label);
  });
}

export function createNavigationWatcher(opts: NavigationWatcherOptions) {
  const debounceMs = opts.debounceMs ?? 250;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let lastQuestionHash = '';
  let activeAbort: AbortController | null = null;

  const trigger = (reason: 'mutation' | 'next_click' | 'spa_nav') => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      const currentText = normalizeWhitespace(opts.getQuestionText?.() ?? '');
      const currentHash = currentText ? hashString(currentText) : '';
      if (currentHash && currentHash === lastQuestionHash && reason === 'mutation') {
        return;
      }
      if (currentHash) {
        lastQuestionHash = currentHash;
      }
      if (activeAbort) {
        activeAbort.abort();
        activeAbort = null;
      }
      opts.onQuestionChanged(reason);
    }, debounceMs);
  };

  const target = opts.getContainer?.() ?? opts.doc.body;
  const observer =
    target && typeof MutationObserver !== 'undefined'
      ? new MutationObserver(() => trigger('mutation'))
      : null;

  if (observer && target) {
    observer.observe(target, { childList: true, subtree: true, characterData: true });
  }

  const onClick = (e: Event) => {
    const clicked = e.target as Element | null;
    if (!clicked) return;

    const customNext = opts.getNextSelectors?.() ?? [];
    const matchedCustom = customNext.some((sel) => {
      try {
        return Boolean(clicked.closest(sel));
      } catch {
        return false;
      }
    });

    if (matchedCustom) {
      trigger('next_click');
      return;
    }

    const btn = clicked.closest('button, a[role="button"], input[type="button"], input[type="submit"]');
    if (btn) {
      const label = normalizeWhitespace(
        btn.textContent || btn.getAttribute('value') || btn.getAttribute('aria-label') || '',
      );
      if (NEXT_TEXT_RE.test(label)) {
        trigger('next_click');
      }
    }
  };

  opts.doc.addEventListener('click', onClick, true);

  const onPopState = () => trigger('spa_nav');
  opts.win.addEventListener('popstate', onPopState);

  const origPushState = opts.win.history.pushState.bind(opts.win.history);
  const origReplaceState = opts.win.history.replaceState.bind(opts.win.history);

  opts.win.history.pushState = (...args) => {
    origPushState(...args);
    trigger('spa_nav');
  };
  opts.win.history.replaceState = (...args) => {
    origReplaceState(...args);
    trigger('spa_nav');
  };

  return {
    beginRequest(): AbortSignal {
      if (activeAbort) activeAbort.abort();
      activeAbort = new AbortController();
      return activeAbort.signal;
    },
    markQuestionHash(text: string) {
      lastQuestionHash = hashString(normalizeWhitespace(text));
    },
    notifyExternalSpaNav() {
      trigger('spa_nav');
    },
    dispose() {
      if (timer) clearTimeout(timer);
      if (activeAbort) activeAbort.abort();
      observer?.disconnect();
      opts.doc.removeEventListener('click', onClick, true);
      opts.win.removeEventListener('popstate', onPopState);
      opts.win.history.pushState = origPushState;
      opts.win.history.replaceState = origReplaceState;
    },
  };
}
