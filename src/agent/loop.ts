import { jsonrepair } from 'jsonrepair';
import type { ExtractedQuestion } from '../scanner/extract';
import type { TemplateFingerprint } from '../scanner/fingerprint';
import type { AnswerPayload } from '../shared/types';
import type { Skill } from '../skills/schema';
import { validateExtraction } from '../skills/validator';
import {
  AnswerPayloadSchema,
  ActionCallSchema,
  type ActionCall,
} from '../protocol/schemas';
import { formatToolResult, generateSessionNonce, parseToolBlock } from '../protocol/parser';
import type { ChatTransport } from '../transport/interface';
import { buildFastPathPrompt, buildLearnSystemPrompt } from './prompts';

export interface ToolExecutor {
  getDomSnapshot(params: { rootSelector?: string; maxLength?: number }): Promise<string>;
  testSelectors(params: {
    question: string;
    options?: string;
    next?: string;
    media?: string;
    type?: 'single_choice' | 'multi_choice' | 'short_text' | 'essay' | 'image_based';
  }): Promise<{ extracted: ExtractedQuestion | null; valid: boolean; reasons: string[] }>;
  captureScreenshot(params: { selector?: string }): Promise<Blob | null>;
  fetchImage(params: { url: string }): Promise<Blob | null>;
  saveSkill(skill: Skill): Promise<void>;
}

export interface LearnLoopOptions {
  transport: ChatTransport;
  executor: ToolExecutor;
  fingerprint: TemplateFingerprint;
  initialSnapshot: string;
  isWebChat?: boolean;
  onStream?: (chunk: string) => void;
  onStatus?: (detail: string) => void;
  onLog?: (entry: string) => void;
}

export type LearnLoopResult =
  | { ok: true; answer: AnswerPayload; skillSaved: boolean }
  | { ok: false; fallbackToManual: true; error: string };

function tryParseDirectAction(text: string, nonce: string): ReturnType<typeof parseToolBlock> {
  const block = parseToolBlock(text, nonce);
  if (block.ok) return block;

  // Allow direct JSON from native tool_calls in ApiTransport
  const trimmed = text.trim();
  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    try {
      const parsed = JSON.parse(trimmed);
      const validated = ActionCallSchema.safeParse(parsed);
      if (validated.success) return { ok: true, call: validated.data };
    } catch {
      // Fall through to block error
    }
  }
  return block;
}

export async function runLearnLoop(opts: LearnLoopOptions): Promise<LearnLoopResult> {
  const maxIterations = opts.isWebChat ? 5 : 6;
  const maxCorrections = 4;
  const nonce = generateSessionNonce();
  const systemPrompt = buildLearnSystemPrompt(nonce);
  const convId = await opts.transport.newConversation();

  let lastTestedExtraction: ExtractedQuestion | null = null;
  let skillSaved = false;
  let pendingImages: Blob[] = [];

  let nextMessage =
    `Pelajari struktur halaman berikut dan jawab soalnya.\n` +
    `Host: ${opts.fingerprint.host}, Path: ${opts.fingerprint.pathPattern}\n` +
    `DOM Snapshot:\n${opts.initialSnapshot}`;

  let corrections = 0;

  for (let iter = 0; iter < maxIterations; iter++) {
    const isLastIter = iter === maxIterations - 1;
    const outboundMessage =
      isLastIter && iter > 0
        ? `${nextMessage}\n[Catatan sistem: Ini iterasi terakhir. Langsung panggil action "answer" dengan jawaban terbaikmu sekarang.]`
        : nextMessage;
    opts.onStatus?.(`Mengirim soal & belajar (${iter + 1}/${maxIterations})...`);
    opts.onLog?.(`LearnLoop iter ${iter + 1}/${maxIterations}: sending (${outboundMessage.length} chars)...`);
    let responseText = '';
    for await (const chunk of opts.transport.send({
      text: outboundMessage,
      images: pendingImages.length > 0 ? pendingImages : undefined,
      conversationId: convId,
      systemPrompt: iter === 0 ? systemPrompt : undefined,
    })) {
      responseText += chunk;
      opts.onStream?.(chunk);
    }
    pendingImages = [];
    opts.onLog?.(`LearnLoop iter ${iter + 1}: received ${responseText.length} chars`);

    const parsed = tryParseDirectAction(responseText, nonce);
    if (!parsed.ok) {
      corrections++;
      if (corrections > maxCorrections) {
        return {
          ok: false,
          fallbackToManual: true,
          error: `Gagal mem-parsing respons agent setelah ${maxCorrections} koreksi: ${parsed.error}`,
        };
      }
      nextMessage = formatToolResult(nonce, {
        result_of: 'parse_error',
        ok: false,
        data: null,
        error: `${parsed.error} Perbaiki format dan kirim ulang satu blok tool.`,
      });
      // Do not consume a learning iteration for format correction
      iter--;
      continue;
    }

    const call: ActionCall = parsed.call;
    opts.onLog?.(`LearnLoop action: ${call.action}`);

    if (call.action === 'answer') {
      return { ok: true, answer: call.params, skillSaved };
    }

    if (call.action === 'get_dom_snapshot') {
      const snap = await opts.executor.getDomSnapshot(call.params);
      nextMessage = formatToolResult(nonce, {
        result_of: 'get_dom_snapshot',
        ok: true,
        data: { snapshot: snap },
        error: null,
      });
      continue;
    }

    if (call.action === 'test_selectors') {
      const res = await opts.executor.testSelectors(call.params);
      lastTestedExtraction = res.extracted;
      nextMessage = formatToolResult(nonce, {
        result_of: 'test_selectors',
        ok: res.valid,
        data: res.extracted,
        error: res.valid ? null : res.reasons.join(' '),
      });
      continue;
    }

    if (call.action === 'capture_screenshot') {
      const blob = await opts.executor.captureScreenshot(call.params);
      if (blob) {
        pendingImages = [blob];
      }
      nextMessage = formatToolResult(nonce, {
        result_of: 'capture_screenshot',
        ok: Boolean(blob),
        data: { captured: Boolean(blob), note: blob ? 'Gambar dilampirkan.' : 'Gagal mengambil screenshot.' },
        error: blob ? null : 'Screenshot gagal diambil.',
      });
      continue;
    }

    if (call.action === 'fetch_image') {
      const blob = await opts.executor.fetchImage(call.params);
      if (blob) {
        pendingImages = [blob];
      }
      nextMessage = formatToolResult(nonce, {
        result_of: 'fetch_image',
        ok: Boolean(blob),
        data: { fetched: Boolean(blob) },
        error: blob ? null : 'Gagal mengunduh gambar.',
      });
      continue;
    }

    if (call.action === 'save_skill') {
      // Deterministic validation before saving
      const check = validateExtraction(lastTestedExtraction, call.params.type);
      if (!check.valid) {
        nextMessage = formatToolResult(nonce, {
          result_of: 'save_skill',
          ok: false,
          data: null,
          error: `Validasi deterministik gagal: ${check.reasons.join(' ')} Uji ulang dengan test_selectors.`,
        });
        continue;
      }

      const skill: Skill = {
        id: opts.fingerprint.skillId,
        match: {
          host: opts.fingerprint.host,
          pathPattern: opts.fingerprint.pathPattern,
          signature: opts.fingerprint.signature,
        },
        extract: {
          question: call.params.question,
          options: call.params.options,
          type: call.params.type,
          next: call.params.next,
          media: {
            strategy: call.params.mediaStrategy,
            selector: call.params.mediaSelector,
          },
        },
        fill: {
          strategy: call.params.fillStrategy,
          target: call.params.fillTarget,
        },
        output: 'both',
        stats: { success: 1, fail: 0, lastUsed: Date.now() },
        version: 1,
      };
      await opts.executor.saveSkill(skill);
      skillSaved = true;
      nextMessage = formatToolResult(nonce, {
        result_of: 'save_skill',
        ok: true,
        data: { skillId: skill.id },
        error: null,
      });
    }
  }

  return {
    ok: false,
    fallbackToManual: true,
    error: `Batas iterasi (${maxIterations}) tercapai tanpa jawaban final.`,
  };
}

export async function runFastPathAnswer(opts: {
  transport: ChatTransport;
  extracted: ExtractedQuestion;
  images?: Blob[];
  onStream?: (chunk: string) => void;
  onLog?: (entry: string) => void;
}): Promise<AnswerPayload> {
  const convId = await opts.transport.newConversation();
  const prompt = buildFastPathPrompt({
    question: opts.extracted.question,
    options: opts.extracted.options.map((o) => ({ label: o.label, text: o.text })),
    type: opts.extracted.type,
  });

  opts.onLog?.(`FastPath: sending prompt (${prompt.length} chars, images=${opts.images?.length ?? 0})`);
  let raw = '';
  for await (const chunk of opts.transport.send({
    text: prompt,
    images: opts.images,
    conversationId: convId,
  })) {
    raw += chunk;
    opts.onStream?.(chunk);
  }
  opts.onLog?.(`FastPath: stream complete (${raw.length} chars), parsing JSON...`);

  const stripped = raw.trim().replace(/^```(?:json)?\s*([\s\S]*?)\s*```$/i, '$1').trim();
  let parsed: unknown;
  try {
    parsed = JSON.parse(stripped);
  } catch {
    parsed = JSON.parse(jsonrepair(stripped));
  }
  return AnswerPayloadSchema.parse(parsed);
}
