import type { ExtractedQuestion } from '../scanner/extract';

export interface ValidationResult {
  valid: boolean;
  reasons: string[];
}

const UI_NOISE_RE = /^(loading|memuat|next|prev|submit|kirim|menu|home|login)$/i;

export function validateExtraction(
  extracted: ExtractedQuestion | null,
  expectedType?: 'single_choice' | 'multi_choice' | 'short_text' | 'essay',
): ValidationResult {
  const reasons: string[] = [];
  if (!extracted) {
    return { valid: false, reasons: ['Elemen soal tidak ditemukan di halaman.'] };
  }

  const q = extracted.question.trim();
  if (q.length < 4) {
    reasons.push('Teks soal terlalu pendek (< 4 karakter).');
  }
  if (UI_NOISE_RE.test(q)) {
    reasons.push(`Teks soal terlihat seperti elemen UI statis ("${q}").`);
  }

  const type = expectedType ?? extracted.type;
  if ((type === 'single_choice' || type === 'multi_choice') && extracted.options.length < 2) {
    reasons.push(`Tipe ${type} memerlukan minimal 2 opsi, ditemukan ${extracted.options.length}.`);
  }

  if (extracted.options.length > 0) {
    const emptyOpts = extracted.options.filter((o) => !o.text.trim()).length;
    if (emptyOpts === extracted.options.length) {
      reasons.push('Semua opsi yang diekstrak kosong.');
    }
  }

  return { valid: reasons.length === 0, reasons };
}

/**
 * Verifies that after moving to the next question, extracted text actually changed
 * (proving selectors don't stick to a static header/title).
 */
export function verifyExtractionChanged(prevQuestion: string, nextQuestion: string): boolean {
  const a = prevQuestion.replace(/\s+/g, ' ').trim();
  const b = nextQuestion.replace(/\s+/g, ' ').trim();
  if (!a || !b) return false;
  return a !== b;
}
