import { describe, it, expect, vi } from 'vitest';
import { WEBCHAT_ADAPTERS } from '../src/transport/adapters/config';
import {
  collectAdapterDebugDump,
  generateStableCandidatesForElement,
  isVolatileClass,
  redactUrlForDump,
} from '../src/transport/adapters/debugDump';
import { AdapterDebugDumpSchema } from '../src/transport/adapters/dumpSchema';
import { runAdapterSelfTest } from '../src/transport/adapters/selfTest';

describe('Selector Candidate Generator', () => {
  it('orders candidates by stability and filters out volatile/generated classes', () => {
    const doc = new DOMParser().parseFromString(
      `<button
        data-testid="send-button"
        aria-label="Send prompt"
        role="button"
        name="submit-btn"
        class="btn-primary css-1x2y3z _aBc1234 item-98765"
      >Send</button>`,
      'text/html',
    );
    const btn = doc.querySelector('button')!;
    const candidates = generateStableCandidatesForElement(btn);

    expect(candidates[0]).toBe("[data-testid='send-button']");
    expect(candidates[1]).toBe("button[aria-label='Send prompt']");
    expect(candidates[2]).toBe("button[role='button']");
    expect(candidates[3]).toBe("button[name='submit-btn']");
    expect(candidates.some((c) => c.includes('css-1x2y3z'))).toBe(false);
    expect(candidates.some((c) => c.includes('_aBc1234'))).toBe(false);
    expect(candidates.some((c) => c.includes('98765'))).toBe(false);
    expect(isVolatileClass('btn-primary')).toBe(false);
    expect(isVolatileClass('css-1x2y3z')).toBe(true);
  });
});

describe('Privacy Redaction & Dump Zod Schema', () => {
  it('strips conversation text, user email, input values, and conversation IDs from URL/href', () => {
    const doc = new DOMParser().parseFromString(
      `<main>
        <a href="/c/550e8400-e29b-41d4-a716-446655440000" title="user@example.com">Rahasia Judul</a>
        <div data-message-author-role="assistant">
          <p>Ini isi percakapan rahasia pengguna.</p>
          <pre><code>const secret = 123;</code></pre>
        </div>
        <div class="composer">
          <textarea id="prompt-textarea" value="Teks rahasia di input">Teks rahasia di input</textarea>
          <button data-testid="send-button" aria-label="Send prompt">Kirim</button>
        </div>
      </main>`,
      'text/html',
    );

    const dump = collectAdapterDebugDump(doc, WEBCHAT_ADAPTERS.chatgpt, {
      url: 'https://chatgpt.com/c/550e8400-e29b-41d4-a716-446655440000?model=gpt-4#top',
      userAgent: 'Vitest-UA',
      extensionVersion: '0.1.0',
    });

    // Validate against Zod schema
    const parsed = AdapterDebugDumpSchema.safeParse(dump);
    expect(parsed.success).toBe(true);

    const serialized = JSON.stringify(dump);
    expect(dump.meta.url).toBe('chatgpt.com/c/:id');
    expect(serialized).not.toContain('model=gpt-4');
    expect(serialized).not.toContain('Rahasia Judul');
    expect(serialized).not.toContain('Ini isi percakapan rahasia pengguna');
    expect(serialized).not.toContain('Teks rahasia di input');
    expect(serialized).not.toContain('const secret = 123');
    expect(serialized).not.toContain('user@example.com');
    expect(serialized).toContain('«text:');
    expect(redactUrlForDump('https://claude.ai/chat/abcdef1234567890abcd?x=1')).toBe(
      'claude.ai/chat/:id',
    );
  });
});

describe('Adapter Self-Test & Debug Logging', () => {
  it('runs all self-test steps, logs with [AA:adapter] when debug=true, and validates dump with selfTest', async () => {
    const doc = new DOMParser().parseFromString(
      `<main>
        <a href="/">New</a>
        <div id="msgs"></div>
        <textarea id="prompt-textarea"></textarea>
        <button data-testid="send-button">Send</button>
      </main>`,
      'text/html',
    );

    const sendBtn = doc.querySelector<HTMLButtonElement>("[data-testid='send-button']")!;
    const inputEl = doc.querySelector<HTMLTextAreaElement>('#prompt-textarea')!;
    const msgs = doc.querySelector('#msgs')!;

    sendBtn.addEventListener('click', () => {
      // Extract nonce from the prompt written into inputEl
      const match = inputEl.value.match(/<start_tools_([a-f0-9]+)>/);
      const nonce = match?.[1] ?? '0000';

      const stopBtn = doc.createElement('button');
      stopBtn.setAttribute('data-testid', 'stop-button');
      doc.body.appendChild(stopBtn);

      setTimeout(() => {
        const msg = doc.createElement('div');
        msg.setAttribute('data-message-author-role', 'assistant');
        const pre = doc.createElement('pre');
        const code = doc.createElement('code');
        code.textContent = `<start_tools_${nonce}>{"action":"ping","params":{"n":1}}</end_tools_${nonce}>`;
        pre.appendChild(code);
        msg.appendChild(pre);
        msgs.appendChild(msg);
        stopBtn.remove();
      }, 250);
    });

    const infoSpy = vi.spyOn(console, 'info').mockImplementation(() => {});
    const report = await runAdapterSelfTest(doc, WEBCHAT_ADAPTERS.chatgpt, {
      debug: true,
      timeoutMs: 3000,
    });

    expect(report.allPassed).toBe(true);
    expect(report.steps.map((s) => s.step)).toEqual([
      'openNewChat',
      'fillInput',
      'clickSend',
      'detectStreamingStart',
      'detectStreamingEnd',
      'extractAssistantText',
      'extractCodeBlock',
      'parseProtocolBlock',
    ]);
    expect(infoSpy).toHaveBeenCalledWith('[AA:adapter]', 'openNewChat', expect.any(Object));
    infoSpy.mockRestore();

    const dump = collectAdapterDebugDump(doc, WEBCHAT_ADAPTERS.chatgpt, {
      url: 'https://chatgpt.com/',
      userAgent: 'Vitest',
      extensionVersion: '0.1.0',
    });
    dump.selfTest = report;
    expect(AdapterDebugDumpSchema.safeParse(dump).success).toBe(true);
  });
});
