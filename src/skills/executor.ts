import type { TemplateFingerprint } from '../scanner/fingerprint';
import { extractWithSelectors, type ExtractedQuestion } from '../scanner/extract';
import type { Skill } from './schema';
import { validateExtraction } from './validator';

export function matchSkill(skills: Skill[], fp: TemplateFingerprint): Skill | null {
  // Exact match by host + pathPattern + signature
  const exact = skills.find(
    (s) =>
      s.match.host === fp.host &&
      s.match.pathPattern === fp.pathPattern &&
      s.match.signature === fp.signature,
  );
  if (exact) return exact;

  // Fallback: host + pathPattern when DOM signature shifted slightly (prefer highest success)
  const candidates = skills
    .filter((s) => s.match.host === fp.host && s.match.pathPattern === fp.pathPattern)
    .sort((a, b) => b.stats.success - b.stats.fail - (a.stats.success - a.stats.fail));

  return candidates[0] ?? null;
}

export function executeSkillExtraction(
  doc: Document,
  skill: Skill,
): { ok: true; data: ExtractedQuestion } | { ok: false; reasons: string[] } {
  const extracted = extractWithSelectors(doc, {
    question: skill.extract.question,
    options: skill.extract.options,
    type: skill.extract.type,
    next: skill.extract.next,
    media: skill.extract.media.selector ? [skill.extract.media.selector] : undefined,
  });

  const validation = validateExtraction(extracted, skill.extract.type);
  if (!validation.valid || !extracted) {
    return { ok: false, reasons: validation.reasons };
  }

  return { ok: true, data: extracted };
}
