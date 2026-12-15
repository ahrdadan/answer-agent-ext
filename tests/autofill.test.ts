import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect, vi } from 'vitest';
import { extractWithSelectors } from '../src/scanner/extract';
import {
  applyAutofill,
  applyHighlight,
  clearHighlights,
  clickNextButton,
} from '../src/fill/autofill';

function loadFixture(name: string): Document {
  const html = readFileSync(resolve(__dirname, 'fixtures', name), 'utf-8');
  return new DOMParser().parseFromString(html, 'text/html');
}

describe('Autofill Engine', () => {
  it('clicks and verifies single_choice radio button', () => {
    const doc = loadFixture('single-choice.html');
    const extracted = extractWithSelectors(doc, {
      question: ['.quiz-stem'],
      options: ['.quiz-options li'],
    })!;

    const res = applyAutofill(
      doc,
      {
        type: 'single_choice',
        answer: 'B',
        answers: ['B'],
        text: null,
        confidence: 0.95,
        explanation: 'Jakarta',
      },
      extracted.options,
    );

    expect(res.applied).toBe(true);
    expect(res.verified).toBe(true);
    const radios = doc.querySelectorAll<HTMLInputElement>('input[type="radio"]');
    expect(radios[1]?.checked).toBe(true);
  });

  it('clicks and verifies multi_choice checkboxes', () => {
    const doc = loadFixture('multi-choice.html');
    const extracted = extractWithSelectors(doc, {
      question: ['.quiz-stem'],
      options: ['.quiz-options label'],
    })!;

    const res = applyAutofill(
      doc,
      {
        type: 'multi_choice',
        answer: null,
        answers: ['2', '5'],
        text: null,
        confidence: 0.9,
        explanation: 'Bilangan prima',
      },
      extracted.options,
    );

    expect(res.applied).toBe(true);
    expect(res.verified).toBe(true);
    const boxes = doc.querySelectorAll<HTMLInputElement>('input[type="checkbox"]');
    expect(boxes[0]?.checked).toBe(true);
    expect(boxes[1]?.checked).toBe(false);
    expect(boxes[2]?.checked).toBe(true);
  });

  it('fills React-style input via native value setter and dispatches input/change', () => {
    const doc = loadFixture('short-text.html');
    const input = doc.querySelector<HTMLInputElement>('.short-answer-input')!;
    const onInput = vi.fn();
    const onChange = vi.fn();
    input.addEventListener('input', onInput);
    input.addEventListener('change', onChange);

    // Simulate React overriding the instance's value setter
    Object.defineProperty(input, 'value', {
      configurable: true,
      get: () => input.getAttribute('data-react-val') ?? '',
      set: (v: string) => {
        input.setAttribute('data-react-val', v);
      },
    });

    const res = applyAutofill(
      doc,
      {
        type: 'short_text',
        answer: null,
        answers: [],
        text: '56',
        confidence: 1,
        explanation: '7 * 8 = 56',
      },
      [],
      '.short-answer-input',
    );

    expect(res.applied).toBe(true);
    expect(onInput).toHaveBeenCalled();
    expect(onChange).toHaveBeenCalled();
  });

  it('fills textarea and contenteditable in essay fixture', () => {
    const doc = loadFixture('essay.html');
    const res1 = applyAutofill(
      doc,
      {
        type: 'essay',
        answer: null,
        answers: [],
        text: 'Fotosintesis mengubah cahaya menjadi energi kimia.',
        confidence: 0.88,
        explanation: 'Ringkas',
      },
      [],
      '.essay-textarea',
    );
    expect(res1.verified).toBe(true);

    const rich = doc.querySelector<HTMLElement>('.rich-editor')!;
    Object.defineProperty(rich, 'isContentEditable', { value: true });
    const res2 = applyAutofill(
      doc,
      {
        type: 'essay',
        answer: null,
        answers: [],
        text: 'Isi editor kaya',
        confidence: 0.88,
        explanation: 'Ringkas',
      },
      [],
      '.rich-editor',
    );
    expect(res2.applied).toBe(true);
    expect(res2.verified).toBe(true);
  });

  it('highlights matching answer option and clears highlights', () => {
    const doc = loadFixture('single-choice.html');
    const extracted = extractWithSelectors(doc, {
      question: ['.quiz-stem'],
      options: ['.quiz-options li'],
    })!;

    const res = applyHighlight(
      doc,
      {
        type: 'single_choice',
        answer: 'B',
        answers: ['B'],
        text: null,
        confidence: 0.95,
        explanation: 'Opsi B benar',
      },
      extracted.options,
    );

    expect(res.highlightedCount).toBe(1);
    expect(doc.querySelectorAll('[data-aa-highlighted="true"]').length).toBe(1);

    clearHighlights(doc);
    expect(doc.querySelectorAll('[data-aa-highlighted="true"]').length).toBe(0);
  });

  it('clicks next button by selector or text heuristic', () => {
    const doc = new DOMParser().parseFromString(
      '<div><button class="next-btn">Next</button></div>',
      'text/html',
    );
    const btn = doc.querySelector('button')!;
    const onClick = vi.fn();
    btn.addEventListener('click', onClick);

    expect(clickNextButton(doc, '.next-btn')).toBe(true);
    expect(clickNextButton(doc)).toBe(true);
    expect(onClick).toHaveBeenCalledTimes(2);
  });
});
