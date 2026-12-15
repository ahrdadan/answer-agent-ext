import type { WebChatAdapterConfig } from './config';

export type WebChatErrorCode =
  | 'NOT_LOGGED_IN'
  | 'RATE_LIMIT_OR_CAPTCHA'
  | 'SELECTOR_MISMATCH'
  | 'TIMEOUT';

export class WebChatAdapterError extends Error {
  constructor(
    public readonly code: WebChatErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'WebChatAdapterError';
  }
}

export function findFirst(doc: Document, selectors: string[]): HTMLElement | null {
  for (const sel of selectors) {
    try {
      const el = doc.querySelector<HTMLElement>(sel);
      if (el) return el;
    } catch {
      // Ignore invalid selector
    }
  }
  return null;
}

export function findLast(doc: Document, selectors: string[]): HTMLElement | null {
  for (const sel of selectors) {
    try {
      const els = doc.querySelectorAll<HTMLElement>(sel);
      if (els.length > 0) return els[els.length - 1] ?? null;
    } catch {
      // Ignore invalid selector
    }
  }
  return null;
}

export function setAdapterInputText(inputEl: HTMLElement, text: string): void {
  inputEl.focus();

  if (inputEl instanceof HTMLTextAreaElement || inputEl instanceof HTMLInputElement) {
    const proto =
      inputEl instanceof HTMLTextAreaElement
        ? HTMLTextAreaElement.prototype
        : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
    if (setter) setter.call(inputEl, text);
    else inputEl.value = text;
    inputEl.dispatchEvent(new Event('input', { bubbles: true }));
    inputEl.dispatchEvent(new Event('change', { bubbles: true }));
    return;
  }

  // contenteditable editor: preserve internal editor state
  if (typeof document.execCommand === 'function') {
    try {
      document.execCommand('selectAll', false);
      document.execCommand('insertText', false, text);
      inputEl.dispatchEvent(new Event('input', { bubbles: true }));
      if ((inputEl.textContent ?? '').includes(text.slice(0, 12))) {
        return;
      }
    } catch {
      // Fall through to InputEvent
    }
  }

  inputEl.dispatchEvent(
    new InputEvent('beforeinput', {
      bubbles: true,
      cancelable: true,
      inputType: 'insertText',
      data: text,
    }),
  );
  inputEl.textContent = text;
  inputEl.dispatchEvent(new Event('input', { bubbles: true }));
}

export function attachExperimentalImage(inputEl: HTMLElement, file: File): boolean {
  if (typeof DataTransfer === 'undefined') return false;
  try {
    const dt = new DataTransfer();
    dt.items.add(file);
    if (typeof ClipboardEvent !== 'undefined') {
      const pasteEv = new ClipboardEvent('paste', {
        bubbles: true,
        cancelable: true,
        clipboardData: dt,
      });
      inputEl.dispatchEvent(pasteEv);
      return true;
    }
    const dropEv = new DragEvent('drop', {
      bubbles: true,
      cancelable: true,
      dataTransfer: dt,
    });
    inputEl.dispatchEvent(dropEv);
    return true;
  } catch {
    return false;
  }
}

export function countAssistantMessages(doc: Document, config: WebChatAdapterConfig): number {
  for (const sel of config.selectors.lastAssistantMessage) {
    try {
      const els = doc.querySelectorAll(sel);
      if (els.length > 0) return els.length;
    } catch {
      // Ignore invalid selector
    }
  }
  return 0;
}

export interface AssistantBaseline {
  count: number;
  lastEl: HTMLElement | null;
  lastText: string;
}

export function getAssistantBaseline(
  doc: Document,
  config: WebChatAdapterConfig,
): AssistantBaseline {
  const count = countAssistantMessages(doc, config);
  const lastEl = findLast(doc, config.selectors.lastAssistantMessage);
  const lastText = lastEl ? extractAssistantCodeOrText(lastEl) : '';
  return { count, lastEl, lastText };
}

export function extractAssistantCodeOrText(messageEl: HTMLElement): string {
  const fullText = (messageEl.textContent ?? '').trim();
  const codeBlocks = messageEl.querySelectorAll('code');
  if (codeBlocks.length > 0) {
    for (let i = codeBlocks.length - 1; i >= 0; i--) {
      const codeText = codeBlocks[i]?.textContent?.trim();
      if (codeText && codeText.includes('<start_tools_')) {
        return codeText;
      }
    }
    if (fullText.includes('<start_tools_')) {
      return fullText;
    }
    const lastCode = codeBlocks[codeBlocks.length - 1];
    const codeText = lastCode?.textContent?.trim();
    if (codeText) return codeText;
  }
  return fullText;
}

export async function waitForCompletion(
  doc: Document,
  config: WebChatAdapterConfig,
  opts: {
    timeoutMs?: number;
    debounceMs?: number;
    pollMs?: number;
    baseline?: AssistantBaseline;
  } = {},
): Promise<string> {
  const timeoutMs = opts.timeoutMs ?? 60000;
  const debounceMs = opts.debounceMs ?? 600;
  const pollMs = opts.pollMs ?? 150;
  const baseline = opts.baseline;
  const start = Date.now();

  let sawGeneration = false;
  let stableSince: number | null = null;
  let lastSnapshot = '';

  while (Date.now() - start < timeoutMs) {
    if (findFirst(doc, config.selectors.captchaOrLimitIndicators)) {
      throw new WebChatAdapterError(
        'RATE_LIMIT_OR_CAPTCHA',
        `${config.label} menampilkan captcha atau batas rate limit.`,
      );
    }

    const stopBtn = findFirst(doc, config.selectors.stop);
    const sendBtn = findFirst(doc, config.selectors.send) as HTMLButtonElement | null;
    const isGenerating = Boolean(stopBtn) || Boolean(sendBtn && sendBtn.disabled);

    if (isGenerating) {
      sawGeneration = true;
      stableSince = null;
    } else {
      const currentCount = countAssistantMessages(doc, config);
      const lastMsg = findLast(doc, config.selectors.lastAssistantMessage);
      const currentText = lastMsg ? extractAssistantCodeOrText(lastMsg) : '';

      const isNewMessage = baseline
        ? currentCount > baseline.count ||
          (lastMsg !== null && lastMsg !== baseline.lastEl) ||
          (currentText !== '' && currentText !== baseline.lastText)
        : Boolean(currentText);

      if (currentText && (sawGeneration || isNewMessage)) {
        if (currentText !== lastSnapshot) {
          lastSnapshot = currentText;
          stableSince = Date.now();
        } else if (stableSince && Date.now() - stableSince >= debounceMs) {
          return currentText;
        }
      }
    }

    await new Promise((r) => setTimeout(r, pollMs));
  }

  throw new WebChatAdapterError(
    'TIMEOUT',
    `Timeout menunggu balasan dari ${config.label}.`,
  );
}

export function checkPreconditions(doc: Document, config: WebChatAdapterConfig): HTMLElement {
  if (findFirst(doc, config.selectors.loginIndicators)) {
    throw new WebChatAdapterError(
      'NOT_LOGGED_IN',
      `Belum login ke ${config.label}. Silakan login terlebih dahulu.`,
    );
  }
  if (findFirst(doc, config.selectors.captchaOrLimitIndicators)) {
    throw new WebChatAdapterError(
      'RATE_LIMIT_OR_CAPTCHA',
      `${config.label} meminta verifikasi captcha atau terkena rate limit.`,
    );
  }
  const input = findFirst(doc, config.selectors.input);
  if (!input) {
    throw new WebChatAdapterError(
      'SELECTOR_MISMATCH',
      `Kotak input ${config.label} tidak ditemukan (selector adapter mungkin perlu diperbarui).`,
    );
  }
  return input;
}
