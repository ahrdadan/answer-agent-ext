export type QuestionType =
  | 'single_choice'
  | 'multi_choice'
  | 'short_text'
  | 'essay'
  | 'image_based';

export type OutputMode = 'display' | 'autofill' | 'both';

export type NextMode = 'manual' | 'auto';

export interface OutputPreferences {
  highlightAnswer: boolean;
  autoClickAnswer: boolean;
  showAnswerText: boolean;
}

export type TransportType = 'api' | 'webchat';

export type WebChatProvider =
  | 'claude'
  | 'chatgpt'
  | 'gemini'
  | 'deepseek'
  | 'perplexity'
  | 'grok';

export type AgentStatus =
  | 'idle'
  | 'scanning'
  | 'learning'
  | 'answering'
  | 'done'
  | 'error'
  | 'manual';

export interface AnswerPayload {
  type: QuestionType;
  answer: string | null;
  answers: string[];
  text: string | null;
  confidence: number;
  explanation: string;
}

export interface SiteProfile {
  host: string;
  outputMode: OutputMode;
  autoNext: boolean;
  output?: OutputPreferences;
  nextMode?: NextMode;
}

export interface ApiSettings {
  baseURL: string;
  apiKey: string;
  model: string;
  supportsImages: boolean;
}

export interface WebChatSettings {
  provider: WebChatProvider;
  experimentalImages: boolean;
}

export interface ExtensionSettings {
  enabled: boolean;
  hideFloatingFull: boolean;
  autoScan: boolean;
  nextMode: NextMode;
  output: OutputPreferences;
  debug: boolean;
  theme: 'light' | 'dark' | 'system';
  transport: TransportType;
  api: ApiSettings;
  webchat: WebChatSettings;
  excludedHosts: string[];
  siteProfiles: Record<string, SiteProfile>;
}

export const DEFAULT_OUTPUT_PREFERENCES: OutputPreferences = {
  highlightAnswer: true,
  autoClickAnswer: true,
  showAnswerText: true,
};

export const DEFAULT_SETTINGS: ExtensionSettings = {
  enabled: true,
  hideFloatingFull: false,
  autoScan: false,
  nextMode: 'manual',
  output: { ...DEFAULT_OUTPUT_PREFERENCES },
  debug: false,
  theme: 'system',
  transport: 'api',
  api: {
    baseURL: 'https://api.openai.com/v1',
    apiKey: '',
    model: 'gpt-4o-mini',
    supportsImages: true,
  },
  webchat: {
    provider: 'chatgpt',
    experimentalImages: false,
  },
  excludedHosts: [],
  siteProfiles: {},
};

export interface PanelState {
  status: AgentStatus;
  statusDetail: string;
  providerLabel: string;
  outputMode: OutputMode;
  output: OutputPreferences;
  nextMode: NextMode;
  autoLoopRunning: boolean;
  autoScan: boolean;
  streamText: string;
  answer: AnswerPayload | null;
  error: string | null;
  warning: string | null;
  autofillVerified: boolean | null;
  logs?: string[];
}
