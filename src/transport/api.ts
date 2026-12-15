import type { ApiSettings } from '../shared/types';
import type { ChatTransport, TransportCapabilities, TransportSendInput } from './interface';

interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string | Array<{ type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } }>;
}

async function blobToDataUrl(blob: Blob): Promise<string> {
  const buf = await blob.arrayBuffer();
  const bytes = new Uint8Array(buf);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]!);
  }
  const mime = blob.type || 'image/png';
  return `data:${mime};base64,${btoa(binary)}`;
}

export class ApiTransport implements ChatTransport {
  readonly capabilities: TransportCapabilities;
  private settings: ApiSettings;
  private conversations = new Map<string, ChatMessage[]>();
  private abortController: AbortController | null = null;
  private onLog?: (msg: string) => void;

  constructor(settings: ApiSettings, onLog?: (msg: string) => void) {
    this.settings = settings;
    this.onLog = onLog;
    this.capabilities = {
      toolCalling: true,
      images: settings.supportsImages,
      streaming: true,
    };
  }

  async newConversation(): Promise<string> {
    const id = `api_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    this.conversations.set(id, []);
    return id;
  }

  abort(): void {
    this.abortController?.abort();
    this.abortController = null;
  }

  async *send(input: TransportSendInput): AsyncIterable<string> {
    if (!this.settings.apiKey) {
      throw new Error('API key belum dikonfigurasi di Pengaturan.');
    }

    const convId = input.conversationId ?? (await this.newConversation());
    const history = this.conversations.get(convId) ?? [];

    if (input.systemPrompt && history.length === 0) {
      history.push({ role: 'system', content: input.systemPrompt });
    }

    if (input.images && input.images.length > 0 && this.capabilities.images) {
      const parts: Array<
        { type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } }
      > = [{ type: 'text', text: input.text }];
      for (const img of input.images) {
        parts.push({ type: 'image_url', image_url: { url: await blobToDataUrl(img) } });
      }
      history.push({ role: 'user', content: parts });
    } else {
      history.push({ role: 'user', content: input.text });
    }

    this.conversations.set(convId, history);

    this.abortController = new AbortController();
    const base = this.settings.baseURL.replace(/\/+$/, '');
    const body: Record<string, unknown> = {
      model: this.settings.model,
      messages: history,
      stream: true,
    };
    if (input.tools && input.tools.length > 0) {
      body.tools = input.tools;
    }

    const endpoint = `${base}/chat/completions`;
    this.onLog?.(
      `Start send to endpoint: POST ${endpoint} (model=${this.settings.model}, messages=${history.length}, images=${input.images?.length ?? 0})`,
    );

    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.settings.apiKey}`,
      },
      body: JSON.stringify(body),
      signal: this.abortController.signal,
    });

    this.onLog?.(`Endpoint response: HTTP ${res.status} ${res.statusText}`);

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`API error ${res.status}: ${errText.slice(0, 200)}`);
    }

    if (!res.body) {
      throw new Error('Response body kosong dari API.');
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let fullText = '';
    let toolCallName = '';
    let toolCallArgs = '';

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';

      for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line.startsWith('data:')) continue;
        const payload = line.slice(5).trim();
        if (payload === '[DONE]') continue;

        try {
          const parsed = JSON.parse(payload) as {
            choices?: Array<{
              delta?: {
                content?: string;
                tool_calls?: Array<{
                  function?: { name?: string; arguments?: string };
                }>;
              };
            }>;
          };
          const delta = parsed.choices?.[0]?.delta;
          if (delta?.content) {
            fullText += delta.content;
            yield delta.content;
          }
          const tc = delta?.tool_calls?.[0]?.function;
          if (tc?.name) toolCallName = tc.name;
          if (tc?.arguments) toolCallArgs += tc.arguments;
        } catch {
          // Ignore malformed SSE chunk
        }
      }
    }

    if (!fullText && toolCallName) {
      const serialized = JSON.stringify({
        action: toolCallName,
        params: toolCallArgs ? JSON.parse(toolCallArgs) : {},
      });
      fullText = serialized;
      yield serialized;
    }

    history.push({ role: 'assistant', content: fullText });
    this.conversations.set(convId, history);
  }
}
