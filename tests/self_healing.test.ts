import { describe, it, expect } from 'vitest';
import { executeSkillExtraction, matchSkill } from '../src/skills/executor';
import type { Skill } from '../src/skills/schema';
import { isHostExcluded } from '../src/storage/settings';

describe('Self-healing & Site Exclusion', () => {
  it('detects broken skill when DOM selectors no longer match', () => {
    const brokenSkill: Skill = {
      id: 'quiz.example.com|/q/:id|1111',
      match: { host: 'quiz.example.com', pathPattern: '/q/:id', signature: '1111' },
      extract: {
        question: ['.old-stem-selector'],
        options: ['.old-options li'],
        type: 'single_choice',
        next: [],
        media: { strategy: 'image_src', selector: '' },
      },
      fill: { strategy: 'click', target: '' },
      output: 'both',
      stats: { success: 3, fail: 0, lastUsed: 0 },
      version: 1,
    };

    const doc = new DOMParser().parseFromString(
      `<div class="new-stem">Pertanyaan baru</div>`,
      'text/html',
    );

    const matched = matchSkill([brokenSkill], {
      host: 'quiz.example.com',
      pathPattern: '/q/:id',
      signature: '1111',
      skillId: 'quiz.example.com|/q/:id|1111',
    });
    expect(matched).not.toBeNull();

    const extraction = executeSkillExtraction(doc, matched!);
    expect(extraction.ok).toBe(false);
  });

  it('respects excluded host and subdomain matching', () => {
    expect(isHostExcluded('bank.example.com', ['example.com'])).toBe(true);
    expect(isHostExcluded('quiz.other.com', ['example.com'])).toBe(false);
  });
});
