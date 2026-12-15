import type { ExtractedOption } from '../scanner/extract';
import type { AnswerPayload } from '../shared/types';
import { normalizeWhitespace } from '../shared/hash';

export interface AutofillResult {
  applied: boolean;
  verified: boolean;
  reason?: string;
}

function setNativeValue(el: HTMLInputElement | HTMLTextAreaElement, value: string): void {
  const proto =
    el instanceof HTMLTextAreaElement
      ? HTMLTextAreaElement.prototype
      : HTMLInputElement.prototype;
  const descriptor = Object.getOwnPropertyDescriptor(proto, 'value');
  if (descriptor?.set) {
    descriptor.set.call(el, value);
  } else {
    el.value = value;
  }
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
}

function fillContentEditable(el: HTMLElement, text: string): boolean {
  el.focus();

  const beforeInput = new InputEvent('beforeinput', {
    bubbles: true,
    cancelable: true,
    inputType: 'insertText',
    data: text,
  });
  el.dispatchEvent(beforeInput);

  if (typeof document.execCommand === 'function') {
    try {
      document.execCommand('selectAll', false);
      const ok = document.execCommand('insertText', false, text);
      if (ok && normalizeWhitespace(el.textContent ?? '').includes(normalizeWhitespace(text))) {
        el.dispatchEvent(new Event('input', { bubbles: true }));
        return true;
      }
    } catch {
      // Fallback below
    }
  }

  // Simulated paste fallback
  if (typeof DataTransfer !== 'undefined' && typeof ClipboardEvent !== 'undefined') {
    try {
      const dt = new DataTransfer();
      dt.setData('text/plain', text);
      const pasteEv = new ClipboardEvent('paste', {
        bubbles: true,
        cancelable: true,
        clipboardData: dt,
      });
      el.dispatchEvent(pasteEv);
    } catch {
      // Ignore if jsdom lacks ClipboardEvent
    }
  }

  if (!normalizeWhitespace(el.textContent ?? '').includes(normalizeWhitespace(text))) {
    el.textContent = text;
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }

  return normalizeWhitespace(el.textContent ?? '') === normalizeWhitespace(text);
}

function findMatchingOption(
  options: ExtractedOption[],
  targetKey: string,
): ExtractedOption | undefined {
  const clean = normalizeWhitespace(targetKey).toLowerCase();
  // 1. Exact label match (e.g. "B", "2")
  const byLabel = options.find((o) => o.label.toLowerCase() === clean);
  if (byLabel) return byLabel;

  // 2. Numeric index match (0-based or 1-based)
  if (/^\d+$/.test(clean)) {
    const idx = Number(clean);
    if (options[idx]) return options[idx];
    if (idx > 0 && options[idx - 1]) return options[idx - 1];
  }

  // 3. Text match fallback
  return options.find((o) => normalizeWhitespace(o.text).toLowerCase().includes(clean));
}

function clickAndVerifyChoice(doc: Document, option: ExtractedOption): boolean {
  let rootEl: Element | null = null;
  try {
    rootEl = doc.querySelector(option.selector);
  } catch {
    rootEl = null;
  }
  if (!rootEl) return false;

  const input = rootEl.matches('input[type="radio"], input[type="checkbox"]')
    ? (rootEl as HTMLInputElement)
    : rootEl.querySelector<HTMLInputElement>('input[type="radio"], input[type="checkbox"]');

  const label = rootEl.closest('label') ?? rootEl.querySelector('label');

  if (input) {
    const wasChecked = input.checked;
    if (label) {
      label.click();
    } else {
      input.click();
    }
    if (!input.checked && !wasChecked) {
      input.checked = true;
      input.dispatchEvent(new Event('change', { bubbles: true }));
    }
    return input.checked;
  }

  // Custom ARIA radio/checkbox button
  if (rootEl instanceof HTMLElement) {
    rootEl.click();
    const ariaChecked = rootEl.getAttribute('aria-checked');
    const selected = rootEl.getAttribute('aria-selected');
    return ariaChecked === 'true' || selected === 'true' || rootEl.classList.contains('selected');
  }
  return false;
}

export function applyAutofill(
  doc: Document,
  answer: AnswerPayload,
  options: ExtractedOption[],
  targetSelector?: string,
): AutofillResult {
  if (answer.type === 'single_choice' || answer.type === 'multi_choice') {
    const keys =
      answer.answers.length > 0
        ? answer.answers
        : answer.answer
          ? [answer.answer]
          : [];

    if (keys.length === 0) {
      return { applied: false, verified: false, reason: 'Tidak ada pilihan jawaban untuk diisi.' };
    }

    let verifiedCount = 0;
    for (const key of keys) {
      const opt = findMatchingOption(options, key);
      if (opt && clickAndVerifyChoice(doc, opt)) {
        verifiedCount++;
      }
    }

    const allVerified = verifiedCount === keys.length;
    return {
      applied: verifiedCount > 0,
      verified: allVerified,
      reason: allVerified ? undefined : 'Sebagian atau seluruh opsi gagal diverifikasi.',
    };
  }

  // short_text / essay / image_based text
  const text = answer.text ?? answer.answer ?? '';
  if (!text) {
    return { applied: false, verified: false, reason: 'Teks jawaban kosong.' };
  }

  let targetEl: Element | null = null;
  if (targetSelector) {
    try {
      targetEl = doc.querySelector(targetSelector);
    } catch {
      targetEl = null;
    }
  }
  if (!targetEl) {
    targetEl = doc.querySelector(
      'textarea, [contenteditable="true"], input[type="text"], input:not([type])',
    );
  }

  if (!targetEl) {
    return { applied: false, verified: false, reason: 'Elemen input jawaban tidak ditemukan.' };
  }

  if (targetEl instanceof HTMLInputElement || targetEl instanceof HTMLTextAreaElement) {
    setNativeValue(targetEl, text);
    const verified = targetEl.value === text;
    return {
      applied: true,
      verified,
      reason: verified ? undefined : 'Nilai input tidak berubah setelah autofill.',
    };
  }

  if (targetEl instanceof HTMLElement && targetEl.isContentEditable) {
    const verified = fillContentEditable(targetEl, text);
    return {
      applied: true,
      verified,
      reason: verified ? undefined : 'Contenteditable gagal diverifikasi; gunakan Salin.',
    };
  }

  return { applied: false, verified: false, reason: 'Target elemen tidak mendukung autofill.' };
}

const HIGHLIGHT_ATTR = 'data-aa-highlighted';

export function clearHighlights(doc: Document): void {
  const prev = doc.querySelectorAll(`[${HIGHLIGHT_ATTR}="true"]`);
  prev.forEach((el) => {
    if (el instanceof HTMLElement) {
      el.style.outline = '';
      el.style.outlineOffset = '';
      el.style.backgroundColor = '';
      el.style.transition = '';
    }
    el.removeAttribute(HIGHLIGHT_ATTR);
  });
}

function highlightElement(el: Element): void {
  if (!(el instanceof HTMLElement)) return;
  el.setAttribute(HIGHLIGHT_ATTR, 'true');
  el.style.transition = 'outline 0.2s ease, background-color 0.2s ease';
  el.style.outline = '3px solid #10b981';
  el.style.outlineOffset = '2px';
  el.style.backgroundColor = 'rgba(16, 185, 129, 0.12)';
  if (typeof el.scrollIntoView === 'function') {
    el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }
}

export function applyHighlight(
  doc: Document,
  answer: AnswerPayload,
  options: ExtractedOption[],
  targetSelector?: string,
): { highlightedCount: number } {
  clearHighlights(doc);

  if (answer.type === 'single_choice' || answer.type === 'multi_choice') {
    const keys =
      answer.answers.length > 0
        ? answer.answers
        : answer.answer
          ? [answer.answer]
          : [];
    let count = 0;
    for (const key of keys) {
      const opt = findMatchingOption(options, key);
      if (!opt) continue;
      try {
        const el = doc.querySelector(opt.selector);
        if (el) {
          highlightElement(el);
          count++;
        }
      } catch {
        // Ignore invalid selector
      }
    }
    return { highlightedCount: count };
  }

  let targetEl: Element | null = null;
  if (targetSelector) {
    try {
      targetEl = doc.querySelector(targetSelector);
    } catch {
      targetEl = null;
    }
  }
  if (!targetEl) {
    targetEl = doc.querySelector(
      'textarea, [contenteditable="true"], input[type="text"], input:not([type])',
    );
  }
  if (targetEl) {
    highlightElement(targetEl);
    return { highlightedCount: 1 };
  }
  return { highlightedCount: 0 };
}

const NEXT_TEXT_RE = /^(next|lanjut|selanjutnya|berikutnya|continue|soal berikutnya)\b/i;

export function clickNextButton(doc: Document, nextSelector?: string): boolean {
  if (nextSelector) {
    try {
      const el = doc.querySelector(nextSelector);
      if (el instanceof HTMLElement && !(el as HTMLButtonElement).disabled) {
        el.click();
        return true;
      }
    } catch {
      // Fall through to heuristic
    }
  }

  const candidates = Array.from(
    doc.querySelectorAll('button, a[role="button"], input[type="button"], input[type="submit"]'),
  );
  for (const el of candidates) {
    if (!(el instanceof HTMLElement)) continue;
    if ((el as HTMLButtonElement).disabled) continue;
    if (el.closest('answer-agent-panel')) continue;
    const label = normalizeWhitespace(
      el.textContent || el.getAttribute('aria-label') || (el as HTMLInputElement).value || '',
    );
    if (NEXT_TEXT_RE.test(label)) {
      el.click();
      return true;
    }
  }
  return false;
}
