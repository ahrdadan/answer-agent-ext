import { jsonrepair } from 'jsonrepair';
import { ActionCallSchema, type ActionCall, type ToolResultEnvelope } from './schemas';

export type ParseResult =
  | { ok: true; call: ActionCall }
  | { ok: false; error: string; raw?: string };

export function generateSessionNonce(): string {
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function stripCodeFences(text: string): string {
  const trimmed = text.trim();
  const fenceMatch = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return fenceMatch?.[1] ? fenceMatch[1].trim() : trimmed;
}

/**
 * Extracts the LAST complete <start_tools_{NONCE}>...</end_tools_{NONCE}> block,
 * strips code fences, repairs JSON if needed, and validates with Zod.
 */
export function parseToolBlock(responseText: string, nonce: string): ParseResult {
  const startTag = `<start_tools_${nonce}>`;
  const endTag = `<\/end_tools_${nonce}>`.replace('\\/', '/');

  const lastEnd = responseText.lastIndexOf(endTag);
  if (lastEnd === -1) {
    return {
      ok: false,
      error: `Tag penutup ${endTag} tidak ditemukan. Bungkus tepat satu blok JSON dengan ${startTag}...${endTag}.`,
    };
  }

  const lastStart = responseText.lastIndexOf(startTag, lastEnd);
  if (lastStart === -1) {
    return {
      ok: false,
      error: `Tag pembuka ${startTag} tidak ditemukan sebelum ${endTag}.`,
    };
  }

  const inner = stripCodeFences(
    responseText.slice(lastStart + startTag.length, lastEnd),
  );

  let parsed: unknown;
  try {
    parsed = JSON.parse(inner);
  } catch {
    try {
      parsed = JSON.parse(jsonrepair(inner));
    } catch (err) {
      return {
        ok: false,
        error: `JSON tidak valid: ${err instanceof Error ? err.message : String(err)}`,
        raw: inner,
      };
    }
  }

  const validated = ActionCallSchema.safeParse(parsed);
  if (!validated.success) {
    const issues = validated.error.issues
      .map((i) => `${i.path.join('.') || 'root'}: ${i.message}`)
      .join('; ');
    return {
      ok: false,
      error: `Validasi skema gagal: ${issues}`,
      raw: inner,
    };
  }

  return { ok: true, call: validated.data };
}

export function formatToolResult(nonce: string, envelope: ToolResultEnvelope): string {
  return `<start_results_${nonce}>${JSON.stringify(envelope)}</end_results_${nonce}>`;
}
