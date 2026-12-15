import type { WebChatProvider } from '../shared/types';
import { WEBCHAT_ADAPTERS } from './adapters/config';
import type { ChatTransport, TransportCapabilities, TransportSendInput } from './interface';

async function blobToDataUrl(blob: Blob): Promise<string> {
  const buf = await blob.arrayBuffer();
  const bytes = new Uint8Array(buf);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]!);
  }
  return `data:${blob.type || 'image/png'};base64,${btoa(binary)}`;
}

export class WebChatTransport implements ChatTransport {
  readonly capabilities: TransportCapabilities;
  private provider: WebChatProvider;
  private debug: boolean;
  private activePort: chrome.runtime.Port | null = null;
  private aborted = false;

  constructor(provider: WebChatProvider, experimentalImages = false, debug = false) {
    this.provider = provider;
    this.debug = debug;
    this.capabilities = {
      toolCalling: false,
      images: experimentalImages,
      streaming: false,
    };
  }

  private async getOrCreateProviderTab(): Promise<number> {
    const config = WEBCHAT_ADAPTERS[this.provider];
    const existing = await chrome.tabs.query({ url: config.urlMatch });
    if (existing[0]?.id !== undefined) {
      return existing[0].id;
    }

    const tab = await chrome.tabs.create({
      url: config.baseUrl,
      active: false,
      pinned: true,
    });
    if (tab.id === undefined) {
      throw new Error(`Gagal membuka tab ${config.label}.`);
    }

    // Wait briefly for tab load
    await new Promise<void>((resolve) => {
      const listener = (tabId: number, info: { status?: string }) => {
        if (tabId === tab.id && info.status === 'complete') {
          chrome.tabs.onUpdated.removeListener(listener);
          resolve();
        }
      };
      chrome.tabs.onUpdated.addListener(listener);
      setTimeout(() => {
        chrome.tabs.onUpdated.removeListener(listener);
        resolve();
      }, 10000);
    });

    await this.ensureAdapterReady(tab.id);
    return tab.id;
  }

  private async pingAdapter(tabId: number): Promise<boolean> {
    try {
      const res = (await chrome.tabs.sendMessage(tabId, { type: 'ADAPTER_PING' })) as
        | { ok?: boolean }
        | undefined;
      return Boolean(res?.ok);
    } catch {
      return false;
    }
  }

  private async ensureAdapterReady(tabId: number): Promise<void> {
    if (await this.pingAdapter(tabId)) return;

    // Tab may have been open before extension reload or still initializing; inject adapter script
    if (typeof chrome.scripting?.executeScript === 'function') {
      try {
        await chrome.scripting.executeScript({
          target: { tabId },
          files: [`content-scripts/chat-${this.provider}.js`],
        });
      } catch {
        // Ignore if already injected or restricted; retry ping below
      }
    }

    for (let i = 0; i < 6; i++) {
      await new Promise((r) => setTimeout(r, 250));
      if (await this.pingAdapter(tabId)) return;
    }

    const config = WEBCHAT_ADAPTERS[this.provider];
    throw new Error(
      `Adapter ${config.label} belum siap di tab. Coba refresh tab ${config.label} lalu ulangi.`,
    );
  }

  private async sendOverPort(
    tabId: number,
    payload: {
      action: 'SEND' | 'NEW_CHAT';
      text?: string;
      debug?: boolean;
      images?: Array<{ dataUrl: string; name: string; type: string }>;
    },
  ): Promise<string> {
    await this.ensureAdapterReady(tabId);
    return new Promise((resolve, reject) => {
      const port = chrome.tabs.connect(tabId, { name: 'answer-agent-webchat' });
      this.activePort = port;

      port.onMessage.addListener((msg: { ok: boolean; text?: string; error?: string }) => {
        this.activePort = null;
        port.disconnect();
        if (this.aborted) {
          reject(new Error('Dibatalkan.'));
          return;
        }
        if (msg.ok) {
          resolve(msg.text ?? '');
        } else {
          reject(new Error(msg.error ?? 'Error tidak diketahui dari adapter web chat.'));
        }
      });

      port.onDisconnect.addListener(() => {
        if (this.activePort === port) {
          this.activePort = null;
          const lastErr = chrome.runtime.lastError?.message;
          const config = WEBCHAT_ADAPTERS[this.provider];
          reject(
            new Error(
              lastErr
                ? `Koneksi ke tab ${config.label} terputus (${lastErr}). Coba refresh tab ${config.label}.`
                : `Koneksi ke tab ${config.label} terputus. Pastikan tab ${config.label} terbuka dan tidak direload saat proses berjalan.`,
            ),
          );
        }
      });

      port.postMessage({ ...payload, debug: this.debug });
    });
  }

  async newConversation(): Promise<string> {
    this.aborted = false;
    const tabId = await this.getOrCreateProviderTab();
    await this.sendOverPort(tabId, { action: 'NEW_CHAT' });
    await new Promise((r) => setTimeout(r, 350));
    return `webchat_${this.provider}_${tabId}_${Date.now()}`;
  }

  abort(): void {
    this.aborted = true;
    this.activePort?.disconnect();
    this.activePort = null;
  }

  async *send(input: TransportSendInput): AsyncIterable<string> {
    this.aborted = false;
    const tabId = await this.getOrCreateProviderTab();
    const prompt = input.systemPrompt ? `${input.systemPrompt}\n\n${input.text}` : input.text;

    const images =
      input.images && input.images.length > 0 && this.capabilities.images
        ? await Promise.all(
            input.images.map(async (blob, i) => ({
              dataUrl: await blobToDataUrl(blob),
              name: `image_${i}.png`,
              type: blob.type || 'image/png',
            })),
          )
        : undefined;

    const reply = await this.sendOverPort(tabId, {
      action: 'SEND',
      text: prompt,
      images,
    });
    yield reply;
  }
}
