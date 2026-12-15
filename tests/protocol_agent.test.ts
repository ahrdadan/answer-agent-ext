import { describe, it, expect, vi } from 'vitest';
import { formatToolResult, parseToolBlock } from '../src/protocol/parser';
import { getOpenAiToolDefinitions } from '../src/protocol/tools';
import { validateExtraction, verifyExtractionChanged } from '../src/skills/validator';
import { runFastPathAnswer, runLearnLoop, type ToolExecutor } from '../src/agent/loop';
import type { ChatTransport, TransportSendInput } from '../src/transport/interface';
import type { Skill } from '../src/skills/schema';

class MockTransport implements ChatTransport {
  readonly capabilities = { toolCalling: false, images: false, streaming: true };
  sentInputs: TransportSendInput[] = [];
  private responses: string[];
  private idx = 0;

  constructor(responses: string[]) {
    this.responses = responses;
  }

  async newConversation(): Promise<string> {
    return 'mock_conv_1';
  }

  abort(): void {}

  async *send(input: TransportSendInput): AsyncIterable<string> {
    this.sentInputs.push(input);
    const reply = this.responses[this.idx++] ?? '';
    yield reply;
  }
}

describe('Protocol Parser', () => {
  const nonce = 'abc123';

  it('extracts the last complete block, strips code fences, and repairs minor JSON errors', () => {
    const raw = `
<start_tools_${nonce}>
{"action":"get_dom_snapshot","params":{}}
</end_tools_${nonce}>
\`\`\`json
<start_tools_${nonce}>
{action: 'test_selectors', params: {question: '.q', options: '.opt'},}
</end_tools_${nonce}>
\`\`\`
`;
    const res = parseToolBlock(raw, nonce);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.call.action).toBe('test_selectors');
      if (res.call.action === 'test_selectors') {
        expect(res.call.params.question).toBe('.q');
      }
    }
  });

  it('returns specific Zod error on unknown action', () => {
    const raw = `<start_tools_${nonce}>{"action":"eval_js","params":{}}</end_tools_${nonce}>`;
    const res = parseToolBlock(raw, nonce);
    expect(res.ok).toBe(false);
  });

  it('formats tool results with matching nonce tags', () => {
    const formatted = formatToolResult(nonce, {
      result_of: 'test_selectors',
      ok: true,
      data: { count: 3 },
      error: null,
    });
    expect(formatted).toContain(`<start_results_${nonce}>`);
    expect(formatted).toContain(`</end_results_${nonce}>`);
  });

  it('generates OpenAI tool definitions from the same Zod schemas', () => {
    const tools = getOpenAiToolDefinitions();
    const names = tools.map((t) => t.function.name);
    expect(names).toEqual([
      'get_dom_snapshot',
      'test_selectors',
      'capture_screenshot',
      'fetch_image',
      'save_skill',
      'answer',
    ]);
  });
});

describe('Skill Validator', () => {
  it('rejects static UI noise and insufficient options', () => {
    expect(
      validateExtraction({
        question: 'Loading',
        options: [],
        type: 'short_text',
        media: [],
        hasNextButton: false,
      }).valid,
    ).toBe(false);

    expect(
      validateExtraction(
        {
          question: 'Pilih satu jawaban',
          options: [{ index: 0, label: 'A', text: 'Satu', selector: '.a' }],
          type: 'single_choice' as const,
          media: [],
          hasNextButton: false,
        },
        'single_choice',
      ).valid,
    ).toBe(false);
  });

  it('verifies extraction changed between questions', () => {
    expect(verifyExtractionChanged('Soal 1', 'Soal 2')).toBe(true);
    expect(verifyExtractionChanged('Judul Kuis', 'Judul Kuis')).toBe(false);
  });
});

describe('Agent Learn Loop & Fast Path', () => {
  it('completes learn loop: test_selectors -> save_skill -> answer', async () => {
    const savedSkills: Skill[] = [];
    const executor: ToolExecutor = {
      getDomSnapshot: vi.fn(async () => '<div>snap</div>'),
      testSelectors: vi.fn(async () => ({
        extracted: {
          question: 'Apa ibu kota Indonesia?',
          options: [
            { index: 0, label: 'A', text: 'Bandung', selector: '.o1' },
            { index: 1, label: 'B', text: 'Jakarta', selector: '.o2' },
          ],
          type: 'single_choice' as const,
          media: [],
          hasNextButton: true,
        },
        valid: true,
        reasons: [],
      })),
      captureScreenshot: vi.fn(async () => null),
      fetchImage: vi.fn(async () => null),
      saveSkill: vi.fn(async (s) => {
        savedSkills.push(s);
      }),
    };

    // We inspect the nonce from the first systemPrompt sent to MockTransport
    const responses: string[] = [];
    const transport: ChatTransport = {
      capabilities: { toolCalling: false, images: false, streaming: true },
      newConversation: async () => 'c1',
      abort: () => {},
      async *send(input) {
        const match = input.systemPrompt?.match(/<start_tools_([a-f0-9]+)>/);
        const nonce = match?.[1] ?? responses[0]!;
        if (match?.[1]) responses[0] = match[1];
        const n = responses[0]!;
        if (input.text.includes('DOM Snapshot')) {
          yield `<start_tools_${n}>{"action":"test_selectors","params":{"question":".q","options":".opt"}}</end_tools_${n}>`;
        } else if (input.text.includes('"result_of":"test_selectors"')) {
          yield `<start_tools_${n}>{"action":"save_skill","params":{"question":[".q"],"options":[".opt"],"type":"single_choice","next":[".next"]}}</end_tools_${n}>`;
        } else {
          yield `<start_tools_${n}>{"action":"answer","params":{"type":"single_choice","answer":"B","answers":["B"],"text":null,"confidence":0.95,"explanation":"Jakarta"}}</end_tools_${n}>`;
        }
      },
    };

    const res = await runLearnLoop({
      transport,
      executor,
      fingerprint: {
        host: 'quiz.example.com',
        pathPattern: '/q/:id',
        signature: 'deadbeef',
        skillId: 'quiz.example.com|/q/:id|deadbeef',
      },
      initialSnapshot: '<div class="q">Apa ibu kota Indonesia?</div>',
    });

    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.skillSaved).toBe(true);
      expect(res.answer.answer).toBe('B');
    }
    expect(savedSkills).toHaveLength(1);
  });

  it('fast path sends only question and options without DOM', async () => {
    const transport = new MockTransport([
      '{"type":"single_choice","answer":"B","answers":["B"],"text":null,"confidence":0.9,"explanation":"Jakarta"}',
    ]);

    const answer = await runFastPathAnswer({
      transport,
      extracted: {
        question: 'Ibu kota RI?',
        options: [
          { index: 0, label: 'A', text: 'Bandung', selector: '.a' },
          { index: 1, label: 'B', text: 'Jakarta', selector: '.b' },
        ],
        type: 'single_choice',
        media: [],
        hasNextButton: false,
      },
    });

    expect(answer.answer).toBe('B');
    expect(transport.sentInputs[0]?.text).not.toContain('<div');
    expect(transport.sentInputs[0]?.text).toContain('Ibu kota RI?');
  });
});
