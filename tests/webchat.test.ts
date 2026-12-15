import { describe, it, expect, vi } from 'vitest';
import { WEBCHAT_ADAPTERS } from '../src/transport/adapters/config';
import {
  checkPreconditions,
  extractAssistantCodeOrText,
  getAssistantBaseline,
  setAdapterInputText,
  waitForCompletion,
  WebChatAdapterError,
} from '../src/transport/adapters/runner';

describe('WebChat Adapters', () => {
  it('detects login and captcha preconditions with specific error codes', () => {
    const loginDoc = new DOMParser().parseFromString(
      `<a href="/login">Login</a>`,
      'text/html',
    );
    expect(() => checkPreconditions(loginDoc, WEBCHAT_ADAPTERS.claude)).toThrowError(
      WebChatAdapterError,
    );
    try {
      checkPreconditions(loginDoc, WEBCHAT_ADAPTERS.claude);
    } catch (e) {
      expect((e as WebChatAdapterError).code).toBe('NOT_LOGGED_IN');
    }

    const captchaDoc = new DOMParser().parseFromString(
      `<iframe src="https://challenges.cloudflare.com/turnstile"></iframe>`,
      'text/html',
    );
    try {
      checkPreconditions(captchaDoc, WEBCHAT_ADAPTERS.chatgpt);
    } catch (e) {
      expect((e as WebChatAdapterError).code).toBe('RATE_LIMIT_OR_CAPTCHA');
    }
  });

  it('sets input text and dispatches input event', () => {
    const doc = new DOMParser().parseFromString(
      `<textarea id="prompt-textarea"></textarea>`,
      'text/html',
    );
    const el = doc.querySelector<HTMLElement>('#prompt-textarea')!;
    const onInput = vi.fn();
    el.addEventListener('input', onInput);

    setAdapterInputText(el, 'Halo ChatGPT');
    expect((el as HTMLTextAreaElement).value).toBe('Halo ChatGPT');
    expect(onInput).toHaveBeenCalled();
  });

  it('extracts text from the last code element inside assistant message', () => {
    const doc = new DOMParser().parseFromString(
      `<div data-message-author-role="assistant">
        <p>Berikut hasilnya:</p>
        <pre><code>{"old":1}</code></pre>
        <pre><code>&lt;start_tools_abc&gt;{"action":"answer"}&lt;/end_tools_abc&gt;</code></pre>
      </div>`,
      'text/html',
    );
    const msg = doc.querySelector<HTMLElement>("div[data-message-author-role='assistant']")!;
    expect(extractAssistantCodeOrText(msg)).toBe(
      '<start_tools_abc>{"action":"answer"}</end_tools_abc>',
    );
  });

  it('waits until stop button disappears and DOM stabilizes', async () => {
    const doc = new DOMParser().parseFromString(
      `<button data-testid="stop-button">Stop</button>
       <div data-message-author-role="assistant"><code>partial</code></div>`,
      'text/html',
    );

    setTimeout(() => {
      doc.querySelector("[data-testid='stop-button']")?.remove();
      doc.querySelector('code')!.textContent = 'final-json';
    }, 40);

    const res = await waitForCompletion(doc, WEBCHAT_ADAPTERS.chatgpt, {
      timeoutMs: 2000,
      debounceMs: 40,
      pollMs: 15,
    });
    expect(res).toBe('final-json');
  });

  it('ignores previous assistant message using baseline and waits for new reply', async () => {
    const doc = new DOMParser().parseFromString(
      `<div data-message-author-role="assistant">previous-reply</div>`,
      'text/html',
    );
    const baseline = getAssistantBaseline(doc, WEBCHAT_ADAPTERS.chatgpt);

    setTimeout(() => {
      const nextMsg = doc.createElement('div');
      nextMsg.setAttribute('data-message-author-role', 'assistant');
      nextMsg.textContent = 'new-reply';
      doc.body.appendChild(nextMsg);
    }, 60);

    const res = await waitForCompletion(doc, WEBCHAT_ADAPTERS.chatgpt, {
      timeoutMs: 2000,
      debounceMs: 40,
      pollMs: 15,
      baseline,
    });
    expect(res).toBe('new-reply');
  });
});
