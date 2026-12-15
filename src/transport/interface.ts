export interface TransportCapabilities {
  readonly toolCalling: boolean;
  readonly images: boolean;
  readonly streaming: boolean;
}

export interface TransportSendInput {
  text: string;
  images?: Blob[];
  conversationId?: string;
  systemPrompt?: string;
  tools?: unknown[];
}

export interface ChatTransport {
  readonly capabilities: TransportCapabilities;
  send(input: TransportSendInput): AsyncIterable<string>;
  newConversation(): Promise<string>;
  abort(): void;
}
