import { jsonrepair } from 'jsonrepair';
import { z } from 'zod';
import { generateSessionNonce } from '../../protocol/parser';
import type { WebChatAdapterConfig } from './config';
import type { SelfTestReport, SelfTestStepResult } from './dumpSchema';
import {
  attachExperimentalImage,
  checkPreconditions,
  extractAssistantCodeOrText,
  findFirst,
  findLast,
  setAdapterInputText,
} from './runner';

const PingActionSchema = z.object({
  action: z.literal('ping'),
  params: z.object({ n: z.number() }),
});

// Minimal valid 1x1 transparent PNG scaled/tagged as 64x64 test asset (or 64x64 canvas PNG when available)
const FALLBACK_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

export async function createTestPngFile(): Promise<File> {
  if (typeof document !== 'undefined') {
    try {
      const canvas = document.createElement('canvas');
      canvas.width = 64;
      canvas.height = 64;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#0ea5e9';
        ctx.fillRect(0, 0, 64, 64);
        const blob = await new Promise<Blob | null>((resolve) =>
          canvas.toBlob((b) => resolve(b), 'image/png'),
        );
        if (blob) return new File([blob], 'self-test-64x64.png', { type: 'image/png' });
      }
    } catch {
      // Fallback to static base64 PNG
    }
  }
  const binary = atob(FALLBACK_PNG_BASE64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new File([bytes], 'self-test-64x64.png', { type: 'image/png' });
}

export function logAdapter(debug: boolean, step: string, detail: Record<string, unknown>): void {
  if (!debug) return;
  console.info('[AA:adapter]', step, detail);
}

function shortStack(err: unknown): string | undefined {
  if (!(err instanceof Error) || !err.stack) return undefined;
  return err.stack.split('\n').slice(0, 4).join('\n');
}

function parsePingProtocolBlock(raw: string, nonce: string): void {
  const startTag = `<start_tools_${nonce}>`;
  const endTag = `</end_tools_${nonce}>`;
  const lastEnd = raw.lastIndexOf(endTag);
  if (lastEnd === -1) throw new Error(`Tag ${endTag} tidak ditemukan.`);
  const lastStart = raw.lastIndexOf(startTag, lastEnd);
  if (lastStart === -1) throw new Error(`Tag ${startTag} tidak ditemukan.`);

  const inner = raw
    .slice(lastStart + startTag.length, lastEnd)
    .trim()
    .replace(/^```(?:json)?\s*([\s\S]*?)\s*```$/i, '$1')
    .trim();

  let parsed: unknown;
  try {
    parsed = JSON.parse(inner);
  } catch {
    parsed = JSON.parse(jsonrepair(inner));
  }
  PingActionSchema.parse(parsed);
}

export async function runAdapterSelfTest(
  doc: Document,
  config: WebChatAdapterConfig,
  opts: { testImageUpload?: boolean; debug?: boolean; timeoutMs?: number } = {},
): Promise<SelfTestReport> {
  const debug = opts.debug ?? false;
  const timeoutMs = opts.timeoutMs ?? 45000;
  const startedAt = new Date().toISOString();
  const t0 = performance.now();
  const steps: SelfTestStepResult[] = [];
  const nonce = generateSessionNonce();

  const runStep = async <T>(
    step: SelfTestStepResult['step'],
    fn: () => Promise<T> | T,
  ): Promise<{ ok: true; value: T } | { ok: false }> => {
    const s0 = performance.now();
    try {
      const value = await fn();
      const durationMs = Math.round(performance.now() - s0);
      steps.push({ step, status: 'pass', durationMs });
      logAdapter(debug, step, { status: 'pass', durationMs });
      return { ok: true, value };
    } catch (err) {
      const durationMs = Math.round(performance.now() - s0);
      const error = err instanceof Error ? err.message : String(err);
      const stack = shortStack(err);
      steps.push({ step, status: 'fail', durationMs, error, stack });
      logAdapter(debug, step, { status: 'fail', durationMs, error });
      return { ok: false };
    }
  };

  // 1. openNewChat
  await runStep('openNewChat', async () => {
    const btn = findFirst(doc, config.selectors.newChat);
    if (!btn) {
      throw new Error(`Tombol/link newChat tidak ditemukan (${config.selectors.newChat.join(', ')})`);
    }
    btn.click();
    await new Promise((r) => setTimeout(r, 400));
  });

  // 2. fillInput
  const promptText =
    `Self-test Answer Agent. Balas HANYA dengan satu blok kode berisi persis:\n` +
    `\`\`\`\n<start_tools_${nonce}>{"action":"ping","params":{"n":1}}</end_tools_${nonce}>\n\`\`\``;

  let inputEl: HTMLElement | null = null;
  await runStep('fillInput', () => {
    inputEl = checkPreconditions(doc, config);
    setAdapterInputText(inputEl, promptText);
  });

  // Optional 9 (placed before clickSend if tested, or recorded as imageUpload)
  if (opts.testImageUpload) {
    await runStep('imageUpload', async () => {
      const target = inputEl ?? findFirst(doc, config.selectors.input);
      if (!target) throw new Error('Kotak input tidak tersedia untuk uji upload gambar.');
      const file = await createTestPngFile();
      const fileInput = findFirst(doc, config.selectors.fileInput) as HTMLInputElement | null;
      if (fileInput && typeof DataTransfer !== 'undefined') {
        const dt = new DataTransfer();
        dt.items.add(file);
        fileInput.files = dt.files;
        fileInput.dispatchEvent(new Event('change', { bubbles: true }));
        return;
      }
      if (!attachExperimentalImage(target, file)) {
        throw new Error('Simulasi paste/drop gambar gagal.');
      }
    });
  }

  // 3. clickSend
  const prevMsgCount = findLast(doc, config.selectors.lastAssistantMessage)
    ? doc.querySelectorAll(config.selectors.lastAssistantMessage[0] ?? 'body').length
    : 0;

  await runStep('clickSend', async () => {
    await new Promise((r) => setTimeout(r, 150));
    const sendBtn = findFirst(doc, config.selectors.send);
    if (!sendBtn) {
      throw new Error(`Tombol kirim tidak ditemukan (${config.selectors.send.join(', ')})`);
    }
    sendBtn.click();
  });

  // 4. detectStreamingStart
  await runStep('detectStreamingStart', async () => {
    const start = Date.now();
    while (Date.now() - start < 8000) {
      const stopBtn = findFirst(doc, config.selectors.stop);
      const sendBtn = findFirst(doc, config.selectors.send) as HTMLButtonElement | null;
      if (stopBtn || sendBtn?.disabled) return;
      await new Promise((r) => setTimeout(r, 120));
    }
    throw new Error('Tidak terdeteksi indikator streaming dimulai (tombol stop / send disabled).');
  });

  // 5. detectStreamingEnd
  await runStep('detectStreamingEnd', async () => {
    const start = Date.now();
    let stableSince: number | null = null;
    let lastText = '';
    while (Date.now() - start < timeoutMs) {
      const stopBtn = findFirst(doc, config.selectors.stop);
      const sendBtn = findFirst(doc, config.selectors.send) as HTMLButtonElement | null;
      const generating = Boolean(stopBtn) || Boolean(sendBtn?.disabled);
      const lastMsg = findLast(doc, config.selectors.lastAssistantMessage);
      const curText = lastMsg ? (lastMsg.textContent ?? '').trim() : '';

      if (!generating && curText) {
        if (curText !== lastText) {
          lastText = curText;
          stableSince = Date.now();
        } else if (stableSince && Date.now() - stableSince >= 450) {
          return;
        }
      } else {
        stableSince = null;
      }
      await new Promise((r) => setTimeout(r, 150));
    }
    throw new Error(
      `Timeout ${timeoutMs}ms menunggu streaming selesai (prevMsgCount=${prevMsgCount}).`,
    );
  });

  // 6. extractAssistantText
  let lastMsgEl: HTMLElement | null = null;
  let extractedText = '';
  await runStep('extractAssistantText', () => {
    lastMsgEl = findLast(doc, config.selectors.lastAssistantMessage);
    if (!lastMsgEl) {
      throw new Error('Elemen pesan asisten terakhir tidak ditemukan.');
    }
    extractedText = (lastMsgEl.textContent ?? '').trim();
    if (!extractedText) {
      throw new Error('Teks pesan asisten terakhir kosong.');
    }
  });

  // 7. extractCodeBlock
  let codeText = '';
  await runStep('extractCodeBlock', () => {
    if (!lastMsgEl) throw new Error('Tidak ada elemen pesan asisten untuk mengambil <code>.');
    const codes = lastMsgEl.querySelectorAll('code');
    if (codes.length === 0) {
      throw new Error('Tidak ada elemen <code> pada pesan asisten terakhir.');
    }
    codeText = extractAssistantCodeOrText(lastMsgEl);
  });

  // 8. parseProtocolBlock
  await runStep('parseProtocolBlock', () => {
    const target = codeText || extractedText;
    if (!target) throw new Error('Tidak ada teks balasan untuk di-parse.');
    parsePingProtocolBlock(target, nonce);
  });

  return {
    startedAt,
    totalDurationMs: Math.round(performance.now() - t0),
    allPassed: steps.every((s) => s.status === 'pass'),
    steps,
  };
}
