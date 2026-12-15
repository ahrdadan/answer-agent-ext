import type { WebChatProvider } from '../../shared/types';

export interface WebChatAdapterConfig {
  provider: WebChatProvider;
  label: string;
  baseUrl: string;
  urlMatch: string;
  selectors: {
    input: string[];
    send: string[];
    stop: string[];
    attachButton: string[];
    fileInput: string[];
    messagesList: string[];
    lastAssistantMessage: string[];
    lastAssistantCode: string[];
    newChat: string[];
    loginIndicators: string[];
    captchaOrLimitIndicators: string[];
  };
}

export const WEBCHAT_ADAPTERS: Record<WebChatProvider, WebChatAdapterConfig> = {
  claude: {
    provider: 'claude',
    label: 'Claude',
    baseUrl: 'https://claude.ai/new',
    urlMatch: 'https://claude.ai/*',
    selectors: {
      input: ["div[contenteditable='true'].ProseMirror", "div[contenteditable='true']"],
      send: ["button[aria-label='Send message']", "button[aria-label='Send Message']"],
      stop: ["button[aria-label='Stop response']", "button[aria-label='Stop Response']"],
      attachButton: ["button[aria-label*='Attach' i]", "button[aria-label*='Upload' i]"],
      fileInput: ["input[type='file']"],
      messagesList: ["[data-testid='conversation-turn']", "main"],
      lastAssistantMessage: ["div[data-is-streaming]", ".font-claude-response", "[data-testid='assistant-message']"],
      lastAssistantCode: ["pre code", "code"],
      newChat: ["a[href='/new']", "button[aria-label='New chat']"],
      loginIndicators: ["a[href*='/login']", "button[data-testid='login-button']"],
      captchaOrLimitIndicators: ["[data-testid='turnstile']", "iframe[src*='challenges.cloudflare.com']"],
    },
  },
  chatgpt: {
    provider: 'chatgpt',
    label: 'ChatGPT',
    baseUrl: 'https://chatgpt.com/',
    urlMatch: 'https://chatgpt.com/*',
    selectors: {
      input: [
        "div[contenteditable='true'][aria-label='Ask ChatGPT']",
        "div[contenteditable='true'][role='textbox'].ProseMirror",
        "#prompt-textarea",
        "div[contenteditable='true'][id='prompt-textarea']",
        "textarea[name='prompt-textarea']",
      ],
      send: [
        "button[data-testid='send-button']",
        "button[aria-label='Send prompt']",
        "button[aria-label='Kirim prompt']",
        "button[aria-label='Send']",
      ],
      stop: [
        "button[data-testid='stop-button']",
        "button[aria-label='Stop streaming']",
        "button[aria-label='Hentikan streaming']",
        "button[aria-label='Stop']",
      ],
      attachButton: ["button[aria-label*='Attach' i]", "button[data-testid='composer-plus-btn']"],
      fileInput: ["input[type='file']"],
      messagesList: ["article[data-testid^='conversation-turn']", "main"],
      lastAssistantMessage: ["div[data-message-author-role='assistant']", "article[data-turn='assistant']"],
      lastAssistantCode: ["pre code", "code"],
      newChat: [
        "button[aria-label='New chat']",
        "a[href='/']",
        "button[data-testid='create-new-chat-button']",
      ],
      loginIndicators: ["button[data-testid='login-button']", "a[href*='/auth/login']"],
      captchaOrLimitIndicators: ["iframe[src*='arkoselabs']", "iframe[src*='challenges.cloudflare.com']"],
    },
  },
  gemini: {
    provider: 'gemini',
    label: 'Gemini',
    baseUrl: 'https://gemini.google.com/app',
    urlMatch: 'https://gemini.google.com/*',
    selectors: {
      input: ["rich-textarea div[contenteditable='true']", "div[contenteditable='true'][role='textbox']"],
      send: ["button.send-button", "button[aria-label='Send message']", "button[aria-label='Kirim pesan']"],
      stop: ["button.stop-button", "button[aria-label='Stop response']"],
      attachButton: ["button[aria-label*='Upload' i]", "button[aria-label*='Add' i]"],
      fileInput: ["input[type='file']"],
      messagesList: ["infinite-scroller", "main"],
      lastAssistantMessage: ["model-response", ".model-response-text", "message-content"],
      lastAssistantCode: ["pre code", "code"],
      newChat: ["a[href='/app']", "button[aria-label='New chat']"],
      loginIndicators: ["a[href*='accounts.google.com/ServiceLogin']"],
      captchaOrLimitIndicators: ["iframe[src*='recaptcha']"],
    },
  },
  deepseek: {
    provider: 'deepseek',
    label: 'DeepSeek',
    baseUrl: 'https://chat.deepseek.com/',
    urlMatch: 'https://chat.deepseek.com/*',
    selectors: {
      input: ["textarea#chat-input", "textarea[placeholder*='DeepSeek' i]", "textarea"],
      send: ["div[role='button'][aria-disabled='false']", "button[type='submit']", "button[aria-label*='Send' i]"],
      stop: ["button[aria-label*='Stop' i]", "div[role='button'][aria-label*='Stop' i]"],
      attachButton: ["button[aria-label*='Upload' i]", "button[aria-label*='Attach' i]"],
      fileInput: ["input[type='file']"],
      messagesList: ["div.ds-markdown", "main"],
      lastAssistantMessage: ["div.ds-markdown", "[data-role='assistant']"],
      lastAssistantCode: ["pre code", "code"],
      newChat: ["a[href='/']", "button[aria-label*='New chat' i]"],
      loginIndicators: ["a[href*='/sign_in']", "button[data-testid='login-button']"],
      captchaOrLimitIndicators: ["iframe[src*='challenges.cloudflare.com']"],
    },
  },
  perplexity: {
    provider: 'perplexity',
    label: 'Perplexity',
    baseUrl: 'https://www.perplexity.ai/',
    urlMatch: 'https://www.perplexity.ai/*',
    selectors: {
      input: ["textarea[placeholder*='Ask' i]", "div[contenteditable='true']", "textarea"],
      send: ["button[aria-label='Submit']", "button[aria-label*='Send' i]", "button[type='submit']"],
      stop: ["button[aria-label*='Stop' i]"],
      attachButton: ["button[aria-label*='Attach' i]", "button[aria-label*='Upload' i]"],
      fileInput: ["input[type='file']"],
      messagesList: ["div.prose", "main"],
      lastAssistantMessage: ["div.prose", "[data-testid='answer']"],
      lastAssistantCode: ["pre code", "code"],
      newChat: ["a[href='/']", "button[aria-label*='New Thread' i]"],
      loginIndicators: ["button[data-testid='login-button']", "a[href*='/login']"],
      captchaOrLimitIndicators: ["iframe[src*='challenges.cloudflare.com']"],
    },
  },
  grok: {
    provider: 'grok',
    label: 'Grok',
    baseUrl: 'https://grok.com/',
    urlMatch: 'https://grok.com/*',
    selectors: {
      input: ["textarea[aria-label*='Ask Grok' i]", "div[contenteditable='true']", "textarea"],
      send: ["button[type='submit']", "button[aria-label*='Send' i]", "button[aria-label*='Submit' i]"],
      stop: ["button[aria-label*='Stop' i]"],
      attachButton: ["button[aria-label*='Attach' i]", "button[aria-label*='Upload' i]"],
      fileInput: ["input[type='file']"],
      messagesList: ["div.message-bubble", "main"],
      lastAssistantMessage: ["div.message-bubble", "div.prose", "[data-testid='assistant-message']"],
      lastAssistantCode: ["pre code", "code"],
      newChat: ["a[href='/']", "button[aria-label*='New chat' i]"],
      loginIndicators: ["a[href*='/login']", "button[data-testid='login-button']"],
      captchaOrLimitIndicators: ["iframe[src*='challenges.cloudflare.com']"],
    },
  },
};
