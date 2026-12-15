import { runFastPathAnswer, runLearnLoop, type ToolExecutor } from '../src/agent/loop';
import {
  captureTabDataUrl,
  cropDataUrl,
  fetchImageInBackground,
} from '../src/background/mediaTools';
import type { ExtractedQuestion } from '../src/scanner/extract';
import type { TemplateFingerprint } from '../src/scanner/fingerprint';
import { resolveQuestionMedia, type MediaFetcher } from '../src/scanner/mediaPipeline';
import { hashString } from '../src/shared/hash';
import type { AnswerPayload } from '../src/shared/types';
import {
  getAllSkills,
  getCachedAnswer,
  saveSkill,
  setCachedAnswer,
} from '../src/storage/db';
import { clearAgentSession, saveAgentSession } from '../src/storage/session';
import {
  getSafePublicSettings,
  getSettings,
  isHostExcluded,
  updateSiteNextMode,
  updateSiteOutputPreferences,
} from '../src/storage/settings';
import { matchSkill } from '../src/skills/executor';
import { ApiTransport } from '../src/transport/api';
import { WebChatTransport } from '../src/transport/webchat';
import type { ChatTransport } from '../src/transport/interface';

import { WEBCHAT_ADAPTERS } from '../src/transport/adapters/config';
import type { WebChatProvider } from '../src/shared/types';

interface ContentToolRequest {
  type: 'TOOL_DOM_SNAPSHOT' | 'TOOL_TEST_SELECTORS' | 'TOOL_GET_RECT' | 'TOOL_EXTRACT_SKILL';
  payload?: unknown;
}

async function findActiveProviderTab(): Promise<{
  tabId: number;
  provider: WebChatProvider;
  url: string;
} | null> {
  const providers = Object.keys(WEBCHAT_ADAPTERS) as WebChatProvider[];
  const allTabs = await chrome.tabs.query({
    url: providers.map((p) => WEBCHAT_ADAPTERS[p].urlMatch),
  });
  // Prefer active/highlighted tab if any, otherwise most recently accessed
  const sorted = [...allTabs].sort((a, b) => Number(b.active) - Number(a.active));
  for (const tab of sorted) {
    if (tab.id === undefined || !tab.url) continue;
    for (const p of providers) {
      const host = new URL(WEBCHAT_ADAPTERS[p].baseUrl).hostname;
      if (tab.url.includes(host)) {
        return { tabId: tab.id, provider: p, url: tab.url };
      }
    }
  }
  return null;
}

function sendToTab<T>(tabId: number, message: ContentToolRequest): Promise<T> {
  return chrome.tabs.sendMessage(tabId, message) as Promise<T>;
}

async function buildTransport(
  onLog?: (entry: string) => void,
): Promise<{ transport: ChatTransport; isWebChat: boolean }> {
  const settings = await getSettings();
  if (settings.transport === 'webchat') {
    return {
      transport: new WebChatTransport(
        settings.webchat.provider,
        settings.webchat.experimentalImages,
        settings.debug,
      ),
      isWebChat: true,
    };
  }
  return {
    transport: new ApiTransport(settings.api, onLog),
    isWebChat: false,
  };
}

export default defineBackground(() => {
  chrome.runtime.onMessage.addListener((message: { type?: string }, _sender, sendResponse) => {
    if (message?.type === 'OPEN_OPTIONS') {
      void chrome.runtime.openOptionsPage();
      sendResponse({ ok: true });
      return false;
    }
    if (message?.type === 'GET_PUBLIC_SETTINGS') {
      void getSettings().then((s) => sendResponse(getSafePublicSettings(s)));
      return true;
    }
    if (message?.type === 'SET_SITE_NEXT_MODE') {
      const m = message as { host?: string; nextMode?: 'manual' | 'auto' };
      if (m.host && (m.nextMode === 'manual' || m.nextMode === 'auto')) {
        void updateSiteNextMode(m.host, m.nextMode).then(() => sendResponse({ ok: true }));
        return true;
      }
      sendResponse({ ok: false });
      return false;
    }
    if (message?.type === 'SET_SITE_OUTPUT') {
      const m = message as {
        host?: string;
        output?: { highlightAnswer: boolean; autoClickAnswer: boolean; showAnswerText: boolean };
      };
      if (m.host && m.output) {
        void updateSiteOutputPreferences(m.host, m.output).then(() => sendResponse({ ok: true }));
        return true;
      }
      sendResponse({ ok: false });
      return false;
    }
    if (message?.type === 'FIND_PROVIDER_TAB') {
      void findActiveProviderTab().then((found) => sendResponse(found));
      return true;
    }
    if (message?.type === 'RUN_ADAPTER_DUMP' || message?.type === 'RUN_ADAPTER_SELF_TEST') {
      const msgObj = message as { type: string; tabId?: number; testImageUpload?: boolean };
      void (async () => {
        try {
          const target =
            typeof msgObj.tabId === 'number'
              ? { tabId: msgObj.tabId }
              : await findActiveProviderTab();
          if (!target) {
            sendResponse({
              ok: false,
              error: 'Tidak ada tab provider (claude.ai / chatgpt.com / gemini.google.com) yang terbuka.',
            });
            return;
          }
          const settings = await getSettings();
          const res = await chrome.tabs.sendMessage(target.tabId, {
            type:
              msgObj.type === 'RUN_ADAPTER_DUMP'
                ? 'ADAPTER_DEBUG_DUMP'
                : 'ADAPTER_SELF_TEST',
            debug: settings.debug,
            testImageUpload: Boolean(msgObj.testImageUpload),
          });
          sendResponse(res);
        } catch (err) {
          sendResponse({
            ok: false,
            error: err instanceof Error ? err.message : String(err),
          });
        }
      })();
      return true;
    }
    return false;
  });

  chrome.webNavigation.onHistoryStateUpdated.addListener((details) => {
    if (details.frameId !== 0) return;
    void chrome.tabs.sendMessage(details.tabId, { type: 'SPA_NAVIGATED', url: details.url }).catch(() => {});
  });

  chrome.runtime.onConnect.addListener((port) => {
    if (port.name !== 'answer-agent-main') return;
    const tabId = port.sender?.tab?.id;
    const windowId = port.sender?.tab?.windowId;
    if (tabId === undefined) return;

    let currentTransport: ChatTransport | null = null;
    port.onDisconnect.addListener(() => {
      currentTransport?.abort();
      void clearAgentSession(tabId);
    });

    port.onMessage.addListener(
      (msg: {
        type: 'RUN_SOLVE';
        fingerprint: TemplateFingerprint;
        initialSnapshot: string;
      }) => {
        if (msg.type !== 'RUN_SOLVE') return;

        void (async () => {
          const settings = await getSettings();
          if (!settings.enabled || isHostExcluded(msg.fingerprint.host, settings.excludedHosts)) {
            port.postMessage({ type: 'STATUS', status: 'idle', detail: 'Situs dinonaktifkan.' });
            return;
          }

          const emitLog = (entry: string) => {
            console.log('[AnswerAgent:bg]', entry);
            try {
              port.postMessage({ type: 'LOG', entry });
            } catch {
              // port already closed
            }
          };

          const { transport, isWebChat } = await buildTransport(emitLog);
          currentTransport = transport;
          emitLog(
            `Background start (transport=${isWebChat ? `webchat:${settings.webchat.provider}` : `api:${settings.api.model}`}, host=${msg.fingerprint.host})`,
          );

          await saveAgentSession({
            tabId,
            nonce: '',
            iteration: 0,
            status: 'learning',
            startedAt: Date.now(),
          });

          try {
            const skills = await getAllSkills();
            const matched = matchSkill(skills, msg.fingerprint);
            emitLog(`Skill match: ${matched ? matched.id : 'none (Learn Path)'}`);

            const fetcher: MediaFetcher = {
              fetchImage: (url) => fetchImageInBackground(url),
              captureElementScreenshot: async (selector) => {
                const rect = await sendToTab<{
                  x: number;
                  y: number;
                  width: number;
                  height: number;
                  devicePixelRatio: number;
                } | null>(tabId, { type: 'TOOL_GET_RECT', payload: { selector } });
                const dataUrl = await captureTabDataUrl(windowId);
                if (!dataUrl) return null;
                return rect ? cropDataUrl(dataUrl, rect) : null;
              },
              captureFullScreenshot: async () => {
                const dataUrl = await captureTabDataUrl(windowId);
                if (!dataUrl) return null;
                const res = await fetch(dataUrl);
                return res.blob();
              },
            };

            // FAST PATH
            if (matched) {
              port.postMessage({
                type: 'STATUS',
                status: 'answering',
                detail: 'Skill cocok (Fast Path)...',
              });

              const extraction = await sendToTab<{
                ok: boolean;
                data?: ExtractedQuestion;
                reasons?: string[];
              }>(tabId, { type: 'TOOL_EXTRACT_SKILL', payload: matched });

              if (extraction.ok && extraction.data) {
                const cacheKey = hashString(
                  extraction.data.question +
                    '|' +
                    extraction.data.options.map((o) => o.text).join('|'),
                );
                const cached = await getCachedAnswer(cacheKey);
                emitLog(
                  `FastPath extracted (type=${extraction.data.type}, opts=${extraction.data.options.length}) | cache=${cached ? 'HIT' : 'MISS'}`,
                );
                if (cached) {
                  port.postMessage({
                    type: 'ANSWER',
                    answer: cached,
                    extracted: extraction.data,
                    warning: null,
                  });
                  return;
                }

                const mediaRes = await resolveQuestionMedia({
                  questionText: extraction.data.question,
                  detectedMedia: extraction.data.media,
                  preferredStrategy: matched.extract.media.strategy,
                  preferredSelector: matched.extract.media.selector,
                  supportsImages: transport.capabilities.images,
                  fetcher,
                });

                port.postMessage({
                  type: 'STATUS',
                  status: 'answering',
                  detail: 'Soal dikirim, sedang dijawab...',
                });

                const answer = await runFastPathAnswer({
                  transport,
                  extracted: extraction.data,
                  images: mediaRes.images,
                  onStream: (chunk) => port.postMessage({ type: 'STREAM', chunk }),
                  onLog: emitLog,
                });

                await saveSkill({
                  ...matched,
                  stats: {
                    ...matched.stats,
                    success: matched.stats.success + 1,
                    lastUsed: Date.now(),
                  },
                });
                await setCachedAnswer(cacheKey, answer, msg.fingerprint.host);

                port.postMessage({
                  type: 'ANSWER',
                  answer,
                  extracted: extraction.data,
                  warning: mediaRes.warning,
                });
                return;
              }

              // Self-healing: mark broken skill and fall back to Learn Path
              await saveSkill({
                ...matched,
                stats: {
                  ...matched.stats,
                  fail: matched.stats.fail + 1,
                  lastUsed: Date.now(),
                },
              });
              port.postMessage({
                type: 'STATUS',
                status: 'learning',
                detail: 'Skill lama gagal validasi, belajar ulang (self-healing)...',
              });
            } else {
              port.postMessage({
                type: 'STATUS',
                status: 'learning',
                detail: 'Situs baru, mempelajari struktur DOM...',
              });
            }

            // LEARN PATH
            let lastExtracted: ExtractedQuestion | undefined;
            const executor: ToolExecutor = {
              getDomSnapshot: (params) =>
                sendToTab<string>(tabId, { type: 'TOOL_DOM_SNAPSHOT', payload: params }),
              testSelectors: async (params) => {
                const res = await sendToTab<{
                  extracted: ExtractedQuestion | null;
                  valid: boolean;
                  reasons: string[];
                }>(tabId, { type: 'TOOL_TEST_SELECTORS', payload: params });
                if (res.extracted) lastExtracted = res.extracted;
                return res;
              },
              captureScreenshot: async (params) => {
                if (params.selector) {
                  return fetcher.captureElementScreenshot(params.selector);
                }
                return fetcher.captureFullScreenshot();
              },
              fetchImage: (params) => fetchImageInBackground(params.url),
              saveSkill: (skill) => saveSkill(skill),
            };

            const learnRes = await runLearnLoop({
              transport,
              executor,
              fingerprint: msg.fingerprint,
              initialSnapshot: msg.initialSnapshot,
              isWebChat,
              onStream: (chunk) => port.postMessage({ type: 'STREAM', chunk }),
              onStatus: (detail) =>
                port.postMessage({ type: 'STATUS', status: 'learning', detail }),
              onLog: emitLog,
            });
            emitLog(`LearnLoop finished: ok=${learnRes.ok}`);

            if (learnRes.ok) {
              port.postMessage({
                type: 'ANSWER',
                answer: learnRes.answer,
                extracted: lastExtracted,
                warning: null,
              });
            } else {
              port.postMessage({
                type: 'MANUAL_FALLBACK',
                error: learnRes.error,
              });
            }
          } catch (err) {
            port.postMessage({
              type: 'ERROR',
              error: err instanceof Error ? err.message : String(err),
            });
          } finally {
            await clearAgentSession(tabId);
          }
        })();
      },
    );
  });
});
