import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect, vi } from 'vitest';
import { getCleanDomSnapshot } from '../src/scanner/snapshot';
import { computeTemplateFingerprint, normalizePathPattern } from '../src/scanner/fingerprint';
import { detectMediaInContainer, questionReferencesImage } from '../src/scanner/media';
import { extractWithSelectors } from '../src/scanner/extract';
import { createNavigationWatcher } from '../src/scanner/navigation';

function parseHtml(html: string): Document {
  return new DOMParser().parseFromString(html, 'text/html');
}

function loadFixture(name: string): Document {
  const html = readFileSync(resolve(__dirname, 'fixtures', name), 'utf-8');
  return parseHtml(html);
}

describe('DOM Snapshot', () => {
  it('strips scripts, styles, generated classes, and sensitive password/payment fields', () => {
    const doc = parseHtml(`
      <html><body>
        <script>alert("xss")</script>
        <style>.x { color: red; }</style>
        <div class="quiz-stem css-1x2y3z">Pertanyaan</div>
        <input type="password" name="secret" value="1234" />
        <input type="text" autocomplete="cc-number" value="4111" />
        <svg width="200" height="100" aria-label="diagram"><path d="M0 0 L100 100" /></svg>
      </body></html>
    `);
    const snap = getCleanDomSnapshot(doc);
    expect(snap).not.toContain('alert');
    expect(snap).not.toContain('color: red');
    expect(snap).not.toContain('css-1x2y3z');
    expect(snap).not.toContain('1234');
    expect(snap).not.toContain('4111');
    expect(snap).toContain('<input type="redacted" />');
    expect(snap).toContain('<svg width="200" height="100" aria-label="diagram" />');
  });

  it('respects maxLength truncation', () => {
    const doc = parseHtml(`<body><p>${'A'.repeat(500)}</p></body>`);
    const snap = getCleanDomSnapshot(doc, { maxLength: 100, maxTextPerNode: 500 });
    expect(snap).toContain('<!-- truncated -->');
  });
});

describe('Template Fingerprint', () => {
  it('normalizes numeric and UUID path segments', () => {
    expect(normalizePathPattern('/course/42/question/99')).toBe('/course/:id/question/:id');
    expect(
      normalizePathPattern('/attempt/550e8400-e29b-41d4-a716-446655440000/view'),
    ).toBe('/attempt/:id/view');
  });

  it('produces identical signature for same structure with different question text', () => {
    const doc1 = loadFixture('single-choice.html');
    const doc2 = loadFixture('single-choice.html');
    doc2.querySelector('.quiz-stem')!.textContent = 'Siapa presiden pertama RI?';

    const fp1 = computeTemplateFingerprint(
      new URL('https://quiz.example.com/course/10/question/1'),
      doc1.body,
    );
    const fp2 = computeTemplateFingerprint(
      new URL('https://quiz.example.com/course/10/question/2'),
      doc2.body,
    );

    expect(fp1.skillId).toBe(fp2.skillId);
  });
});

describe('Extractor across all question fixtures', () => {
  it('extracts single_choice (radio)', () => {
    const doc = loadFixture('single-choice.html');
    const res = extractWithSelectors(doc, {
      question: ['.quiz-stem'],
      options: ['.quiz-options li'],
      next: ['.btn-next'],
    });
    expect(res?.question).toBe('Apa ibu kota negara Indonesia?');
    expect(res?.type).toBe('single_choice');
    expect(res?.options).toHaveLength(3);
    expect(res?.options[1]?.label).toBe('B');
    expect(res?.hasNextButton).toBe(true);
  });

  it('extracts multi_choice (checkbox)', () => {
    const doc = loadFixture('multi-choice.html');
    const res = extractWithSelectors(doc, {
      question: ['.quiz-stem'],
      options: ['.quiz-options label'],
    });
    expect(res?.type).toBe('multi_choice');
    expect(res?.options).toHaveLength(4);
    expect(res?.options[0]?.label).toBe('2');
  });

  it('extracts short_text (input)', () => {
    const doc = loadFixture('short-text.html');
    const res = extractWithSelectors(doc, {
      question: ['.quiz-stem'],
    });
    expect(res?.type).toBe('short_text');
    expect(res?.options).toHaveLength(0);
  });

  it('extracts essay (textarea/contenteditable)', () => {
    const doc = loadFixture('essay.html');
    const res = extractWithSelectors(doc, {
      question: ['.quiz-stem'],
    });
    expect(res?.type).toBe('essay');
  });

  it('detects img, canvas, svg, and background-image in image-question fixture', () => {
    const doc = loadFixture('image-question.html');
    const media = detectMediaInContainer(doc.querySelector('.question-card')!);
    const kinds = media.map((m) => m.kind);
    expect(kinds).toContain('img');
    expect(kinds).toContain('canvas');
    expect(kinds).toContain('svg');
    expect(kinds).toContain('background');
    expect(questionReferencesImage(doc.querySelector('.quiz-stem')!.textContent!)).toBe(true);
  });

  it('works inside an iframe document', () => {
    const iframeDoc = document.implementation.createHTMLDocument('iframe');
    iframeDoc.body.innerHTML = `<div class="q">Soal dalam iframe</div>`;
    const res = extractWithSelectors(iframeDoc, { question: ['.q'] });
    expect(res?.question).toBe('Soal dalam iframe');
  });
});

describe('Navigation Watcher', () => {
  it('debounces DOM mutations, detects SPA pushState, and aborts in-flight requests', async () => {
    const doc = loadFixture('single-choice.html');
    const onChanged = vi.fn();

    const watcher = createNavigationWatcher({
      doc,
      win: window,
      getQuestionText: () => doc.querySelector('.quiz-stem')?.textContent ?? '',
      debounceMs: 20,
      onQuestionChanged: onChanged,
    });

    const signal = watcher.beginRequest();
    expect(signal.aborted).toBe(false);

    window.history.pushState({}, '', '/course/42/question/2');
    await new Promise((r) => setTimeout(r, 50));

    expect(signal.aborted).toBe(true);
    expect(onChanged).toHaveBeenCalledWith('spa_nav');
    watcher.dispose();
  });
});
