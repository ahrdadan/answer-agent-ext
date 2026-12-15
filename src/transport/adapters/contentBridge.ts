import type { WebChatProvider } from '../../shared/types';
import { WEBCHAT_ADAPTERS } from './config';
import { collectAdapterDebugDump } from './debugDump';
import {
  attachExperimentalImage,
  checkPreconditions,
  findFirst,
  getAssistantBaseline,
  setAdapterInputText,
  waitForCompletion,
  WebChatAdapterError,
} from './runner';
import { logAdapter, runAdapterSelfTest } from './selfTest';

export interface WebChatPortRequest {
  action: 'SEND' | 'NEW_CHAT';
  text?: string;
  debug?: boolean;
  images?: Array<{ dataUrl: string; name: string; type: string }>;
}

async function dataUrlToFile(dataUrl: string, name: string, type: string): Promise<File> {
  const res = await fetch(dataUrl);
  const blob = await res.blob();
  return new File([blob], name, { type: type || blob.type || 'image/png' });
}

export function attachWebChatAdapter(provider: WebChatProvider): void {
  const config = WEBCHAT_ADAPTERS[provider];

  chrome.runtime.onMessage.addListener(
    (
      msg: { type?: string; debug?: boolean; testImageUpload?: boolean },
      _sender,
      sendResponse,
    ) => {
      if (msg?.type === 'ADAPTER_PING') {
        sendResponse({ ok: true, provider });
        return false;
      }
      if (msg?.type === 'ADAPTER_DEBUG_DUMP') {
        const dump = collectAdapterDebugDump(document, config, {
          url: window.location.href,
          userAgent: navigator.userAgent,
          extensionVersion: chrome.runtime.getManifest?.().version ?? '0.1.0',
        });
        logAdapter(Boolean(msg.debug), 'debugDump', { provider, url: dump.meta.url });
        sendResponse({ ok: true, dump });
        return false;
      }

      if (msg?.type === 'ADAPTER_SELF_TEST') {
        void (async () => {
          const selfTest = await runAdapterSelfTest(document, config, {
            testImageUpload: Boolean(msg.testImageUpload),
            debug: Boolean(msg.debug),
          });
          const dump = collectAdapterDebugDump(document, config, {
            url: window.location.href,
            userAgent: navigator.userAgent,
            extensionVersion: chrome.runtime.getManifest?.().version ?? '0.1.0',
          });
          dump.selfTest = selfTest;
          sendResponse({ ok: true, dump });
        })();
        return true;
      }
      return false;
    },
  );

  chrome.runtime.onConnect.addListener((port) => {
    if (port.name !== 'answer-agent-webchat') return;

    port.onMessage.addListener((msg: WebChatPortRequest) => {
      void (async () => {
        const debug = Boolean(msg.debug);
        try {
          if (msg.action === 'NEW_CHAT') {
            const newBtn = findFirst(document, config.selectors.newChat);
            logAdapter(debug, 'newChat', { provider, clicked: Boolean(newBtn) });
            port.postMessage({ ok: true });
            if (newBtn) {
              setTimeout(() => newBtn.click(), 50);
            }
            return;
          }

          if (msg.action === 'SEND') {
            const inputEl = checkPreconditions(document, config);
            logAdapter(debug, 'preconditions', { provider, ok: true });

            if (msg.images && msg.images.length > 0) {
              for (const img of msg.images) {
                const file = await dataUrlToFile(img.dataUrl, img.name, img.type);
                const attached = attachExperimentalImage(inputEl, file);
                logAdapter(debug, 'attachImage', { provider, attached });
              }
            }
            const baseline = getAssistantBaseline(document, config);
            setAdapterInputText(inputEl, msg.text ?? '');
            logAdapter(debug, 'fillInput', { provider, length: (msg.text ?? '').length });

            let sendBtn: HTMLButtonElement | null = null;
            for (let i = 0; i < 10; i++) {
              await new Promise((r) => setTimeout(r, 100));
              const candidate = findFirst(document, config.selectors.send) as HTMLButtonElement | null;
              if (candidate && !candidate.disabled && candidate.getAttribute('aria-disabled') !== 'true') {
                sendBtn = candidate;
                break;
              }
            }
            if (!sendBtn) {
              sendBtn = findFirst(document, config.selectors.send) as HTMLButtonElement | null;
            }
            if (!sendBtn) {
              throw new WebChatAdapterError(
                'SELECTOR_MISMATCH',
                `Tombol kirim ${config.label} tidak ditemukan.`,
              );
            }
            sendBtn.click();
            logAdapter(debug, 'clickSend', { provider });

            const reply = await waitForCompletion(document, config, { baseline });
            logAdapter(debug, 'completion', { provider, length: reply.length });
            port.postMessage({ ok: true, text: reply });
          }
        } catch (err) {
          const code = err instanceof WebChatAdapterError ? err.code : 'UNKNOWN';
          const message = err instanceof Error ? err.message : String(err);
          logAdapter(debug, 'error', { provider, code, message });
          port.postMessage({ ok: false, code, error: message });
        }
      })();
    });
  });
}
