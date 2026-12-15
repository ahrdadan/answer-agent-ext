import { normalizeWhitespace } from '../shared/hash';
import type { QuestionType } from '../shared/types';
import { detectMediaInContainer, type DetectedMedia } from './media';

export interface ExtractedOption {
  index: number;
  label: string;
  text: string;
  selector: string;
}

export interface ExtractedQuestion {
  question: string;
  options: ExtractedOption[];
  type: QuestionType;
  media: DetectedMedia[];
  hasNextButton: boolean;
  nextSelector?: string;
}

export interface SelectorSet {
  question: string[];
  options?: string[];
  type?: QuestionType;
  next?: string[];
  media?: string[];
}

export function safeQueryAll(doc: Document | Element, selector: string): Element[] {
  if (!selector || typeof selector !== 'string') return [];
  try {
    return Array.from(doc.querySelectorAll(selector));
  } catch {
    return [];
  }
}

export function queryFirstMatch(doc: Document | Element, selectors: string[]): Element[] {
  for (const sel of selectors) {
    const found = safeQueryAll(doc, sel);
    if (found.length > 0) return found;
  }
  return [];
}

function inferOptionLabel(el: Element, index: number, text: string): string {
  const input = el.matches('input') ? el : el.querySelector('input');
  const val = input?.getAttribute('value')?.trim();
  if (val && val.length <= 8) return val;
  const prefixMatch = text.match(/^([A-Z]|\d+)[.)\]]\s+/);
  if (prefixMatch?.[1]) return prefixMatch[1];
  return String.fromCharCode(65 + index);
}

function inferQuestionType(doc: Document, optionEls: Element[]): QuestionType {
  if (optionEls.length > 0) {
    const hasCheckbox = optionEls.some(
      (el) => el.matches('input[type="checkbox"]') || el.querySelector('input[type="checkbox"]'),
    );
    if (hasCheckbox) return 'multi_choice';
    return 'single_choice';
  }
  if (doc.querySelector('textarea, [contenteditable="true"]')) return 'essay';
  return 'short_text';
}

export function extractWithSelectors(
  doc: Document,
  selectors: SelectorSet,
): ExtractedQuestion | null {
  const qEls = queryFirstMatch(doc, selectors.question);
  const question = normalizeWhitespace(
    qEls.map((el) => el.textContent ?? '').join(' '),
  );
  if (!question) return null;

  const optEls = selectors.options?.length ? queryFirstMatch(doc, selectors.options) : [];
  const options: ExtractedOption[] = optEls.map((el, idx) => {
    const text = normalizeWhitespace(el.textContent ?? '');
    const label = inferOptionLabel(el, idx, text);
    const id = el.id ? `#${CSS.escape(el.id)}` : '';
    return {
      index: idx,
      label,
      text,
      selector: id || `${selectors.options?.[0] ?? ''}:nth-of-type(${idx + 1})`,
    };
  });

  const mediaRoot =
    (selectors.media?.length ? queryFirstMatch(doc, selectors.media)[0] : null) ??
    qEls[0]?.parentElement ??
    doc.body;

  const media = mediaRoot ? detectMediaInContainer(mediaRoot) : [];
  let matchedNextSelector: string | undefined;
  let nextEls: Element[] = [];
  if (selectors.next?.length) {
    for (const sel of selectors.next) {
      const found = safeQueryAll(doc, sel);
      if (found.length > 0) {
        nextEls = found;
        matchedNextSelector = sel;
        break;
      }
    }
  }

  const baseType = selectors.type ?? inferQuestionType(doc, optEls);
  const type: QuestionType =
    media.length > 0 && baseType !== 'image_based' ? baseType : baseType;

  return {
    question,
    options,
    type,
    media,
    hasNextButton: nextEls.length > 0,
    nextSelector: matchedNextSelector,
  };
}
