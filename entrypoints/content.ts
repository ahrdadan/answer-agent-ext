import '../src/ui/tailwind.css';
import { h, render } from 'preact';
import {
  applyAutofill,
  applyHighlight,
  clearHighlights,
  clickNextButton,
} from '../src/fill/autofill';
import { extractWithSelectors, type ExtractedQuestion } from '../src/scanner/extract';
import { computeTemplateFingerprint } from '../src/scanner/fingerprint';
import { createNavigationWatcher } from '../src/scanner/navigation';
import { getCleanDomSnapshot } from '../src/scanner/snapshot';
import {
  DEFAULT_OUTPUT_PREFERENCES,
  type AnswerPayload,
  type NextMode,
  type OutputMode,
  type OutputPreferences,
  type PanelState,
} from '../src/shared/types';
import { executeSkillExtraction } from '../src/skills/executor';
import type { Skill } from '../src/skills/schema';
import { validateExtraction } from '../src/skills/validator';
import { FloatingPanel, type FloatingPos } from '../src/ui/FloatingPanel';

interface PublicSettings {
  enabled: boolean;
  hideFloatingFull?: boolean;
  autoScan: boolean;
  nextMode: NextMode;
  output: OutputPreferences;
  debug?: boolean;
  theme: 'light' | 'dark' | 'system';
  providerLabel: string;
  excludedHosts: string[];
  siteProfiles: Record<
    string,
    { outputMode: OutputMode; autoNext: boolean; output?: OutputPreferences; nextMode?: NextMode }
  >;
}

const UI_PREF_KEY = 'answer_agent_floating_ui';
const SETTINGS_KEY = 'answer_agent_settings';

export default defineContentScript({
  matches: ['<all_urls>'],
  allFrames: true,
  matchAboutBlank: true,
  cssInjectionMode: 'ui',
  async main(ctx) {
    if (window !== window.top) {
      return;
    }

    const publicSettings = (await chrome.runtime
      .sendMessage({ type: 'GET_PUBLIC_SETTINGS' })
      .catch(() => null)) as PublicSettings | null;

    const host = window.location.hostname.toLowerCase();
    const checkHostExcluded = (excludedHosts: string[] | undefined) =>
      (excludedHosts ?? []).some(
        (p) => host === p.toLowerCase() || host.endsWith(`.${p.toLowerCase()}`),
      );
    let isExtensionActive =
      !publicSettings || (publicSettings.enabled && !checkHostExcluded(publicSettings.excludedHosts));
    let hideFloatingFull = Boolean(publicSettings?.hideFloatingFull);

    const siteProfile = publicSettings?.siteProfiles[host];
    const initialOutputMode: OutputMode = siteProfile?.outputMode ?? 'both';
    const initialOutput: OutputPreferences =
      siteProfile?.output ??
      publicSettings?.output ?? { ...DEFAULT_OUTPUT_PREFERENCES };
    const initialNextMode: NextMode =
      siteProfile?.nextMode ?? publicSettings?.nextMode ?? 'manual';

    const uiStored = (await chrome.storage.local
      .get(UI_PREF_KEY)
      .catch(() => ({}))) as Record<string, { pos?: FloatingPos; hidden?: boolean } | undefined>;
    let floatingPos: FloatingPos = uiStored[UI_PREF_KEY]?.pos ?? { right: 20, top: 24 };
    let floatingHidden: boolean = uiStored[UI_PREF_KEY]?.hidden ?? false;

    const persistUiPref = (pos: FloatingPos, hidden: boolean) => {
      floatingPos = pos;
      floatingHidden = hidden;
      void chrome.storage.local.set({ [UI_PREF_KEY]: { pos, hidden } }).catch(() => {});
    };

    let state: PanelState = {
      status: 'idle',
      statusDetail: 'Klik tombol Sparkles untuk mulai menjawab.',
      providerLabel: publicSettings?.providerLabel ?? 'API',
      outputMode: initialOutputMode,
      output: initialOutput,
      nextMode: initialNextMode,
      autoLoopRunning: false,
      autoScan: publicSettings?.autoScan ?? false,
      streamText: '',
      answer: null,
      error: null,
      warning: null,
      autofillVerified: null,
      logs: [],
    };

    const appendLog = (currentLogs: string[] | undefined, entry: string): string[] => {
      const now = new Date();
      const ts = now.toTimeString().slice(0, 8);
      const line = `[${ts}] ${entry}`;
      console.log('[AnswerAgent]', line);
      const next = [...(currentLogs ?? []), line];
      return next.length > 80 ? next.slice(next.length - 80) : next;
    };

    let lastExtracted: ExtractedQuestion | undefined;
    let activePort: chrome.runtime.Port | null = null;
    let pickerCleanup: (() => void) | null = null;
    let autoNextTimer: number | null = null;

    const stopAutoLoop = () => {
      if (autoNextTimer !== null) {
        window.clearTimeout(autoNextTimer);
        autoNextTimer = null;
      }
      activePort?.disconnect();
      activePort = null;
      state = {
        ...state,
        autoLoopRunning: false,
        status: state.answer ? 'done' : 'idle',
        statusDetail: 'Loop otomatis dihentikan.',
        logs: appendLog(state.logs, 'Auto loop dihentikan.'),
      };
      renderPanel();
    };

    const computeIsDark = (theme?: 'light' | 'dark' | 'system') =>
      theme === 'dark' ||
      (theme !== 'light' &&
        (window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false));

    let isDark = computeIsDark(publicSettings?.theme);

    let containerEl: HTMLElement | null = null;
    let shadowHostEl: HTMLElement | null = null;

    let initialShowConsole = Boolean(import.meta.env?.DEV || publicSettings?.debug);

    const renderPanel = () => {
      if (!containerEl) return;
      const shouldShow = isExtensionActive && !hideFloatingFull;
      if (shadowHostEl) {
        shadowHostEl.style.display = shouldShow ? '' : 'none';
      }
      if (!shouldShow) {
        render(null, containerEl);
        return;
      }
      render(
        h(FloatingPanel, {
          state,
          isDark,
          initialShowConsole,
          hidden: floatingHidden,
          initialPos: floatingPos,
          onPosChange: (pos) => persistUiPref(pos, floatingHidden),
          onToggleHidden: (hidden) => {
            persistUiPref(floatingPos, hidden);
            renderPanel();
          },
          onRescan: () => {
            if (state.nextMode === 'auto') {
              state = { ...state, autoLoopRunning: true };
            }
            startSolve();
          },
          onStopAutoLoop: stopAutoLoop,
          onCopy: () => {
            const text =
              state.answer?.text ??
              (state.answer?.answers.length
                ? state.answer.answers.join(', ')
                : state.answer?.answer ?? '');
            if (text) void navigator.clipboard?.writeText(text);
          },
          onAutofill: () => {
            if (!state.answer) return;
            const res = applyAutofill(document, state.answer, lastExtracted?.options ?? []);
            state = {
              ...state,
              autofillVerified: res.verified,
              warning: res.verified ? state.warning : res.reason ?? state.warning,
            };
            renderPanel();
          },
          onToggleNextMode: () => {
            const nextMode: NextMode = state.nextMode === 'manual' ? 'auto' : 'manual';
            state = {
              ...state,
              nextMode,
              autoLoopRunning: nextMode === 'manual' ? false : state.autoLoopRunning,
            };
            renderPanel();
            void chrome.runtime
              .sendMessage({ type: 'SET_SITE_NEXT_MODE', host, nextMode })
              .catch(() => {});
          },
          onToggleOutputPref: (key) => {
            const nextOutput: OutputPreferences = {
              ...state.output,
              [key]: !state.output[key],
            };
            if (key === 'highlightAnswer' && !nextOutput.highlightAnswer) {
              clearHighlights(document);
            }
            state = { ...state, output: nextOutput };
            renderPanel();
            void chrome.runtime
              .sendMessage({ type: 'SET_SITE_OUTPUT', host, output: nextOutput })
              .catch(() => {});
          },
          onToggleAutoScan: () => {
            state = { ...state, autoScan: !state.autoScan };
            renderPanel();
          },
          onOpenOptions: () => {
            void chrome.runtime.sendMessage({ type: 'OPEN_OPTIONS' });
          },
          onClearLogs: () => {
            state = { ...state, logs: [] };
            renderPanel();
          },
        }),
        containerEl,
      );
    };

    const enableManualPicker = () => {
      pickerCleanup?.();
      const onClick = (e: MouseEvent) => {
        const target = e.target as Element | null;
        if (!target || target.closest('answer-agent-panel')) return;
        e.preventDefault();
        e.stopPropagation();
        pickerCleanup?.();
        const text = (target.textContent ?? '').trim();
        state = {
          ...state,
          status: 'idle',
          statusDetail: `Elemen dipilih manual (${text.slice(0, 40)}...). Klik Scan ulang.`,
        };
        renderPanel();
      };
      document.addEventListener('click', onClick, true);
      pickerCleanup = () => document.removeEventListener('click', onClick, true);
    };

    const startSolve = () => {
      if (autoNextTimer !== null) {
        window.clearTimeout(autoNextTimer);
        autoNextTimer = null;
      }
      clearHighlights(document);
      activePort?.disconnect();
      const port = chrome.runtime.connect({ name: 'answer-agent-main' });
      activePort = port;

      const fp = computeTemplateFingerprint(new URL(window.location.href), document.body);
      const snap = getCleanDomSnapshot(document);
      let streamStarted = false;

      state = {
        ...state,
        status: 'scanning',
        statusDetail: 'Memindai halaman & menyiapkan soal...',
        streamText: '',
        answer: null,
        error: null,
        warning: null,
        autofillVerified: null,
        logs: appendLog(
          state.logs,
          `RUN_SOLVE (mode=${state.nextMode}, host=${fp.host}, snap=${snap.length} chars)`,
        ),
      };
      renderPanel();

      port.onDisconnect.addListener(() => {
        if (activePort !== port) return;
        activePort = null;
        const stillBusy =
          state.status === 'scanning' ||
          state.status === 'learning' ||
          state.status === 'answering';
        if (stillBusy) {
          state = {
            ...state,
            autoLoopRunning: false,
            status: 'error',
            statusDetail: 'Koneksi ke background terputus.',
            error: 'Port terputus sebelum jawaban diterima.',
            logs: appendLog(state.logs, 'PORT DISCONNECTED sebelum jawaban diterima.'),
          };
          renderPanel();
        }
      });

      port.onMessage.addListener(
        (msg: {
          type: string;
          status?: PanelState['status'];
          detail?: string;
          chunk?: string;
          entry?: string;
          answer?: AnswerPayload;
          extracted?: ExtractedQuestion;
          warning?: string | null;
          error?: string;
        }) => {
          if (msg.type === 'LOG' && msg.entry) {
            state = {
              ...state,
              logs: appendLog(state.logs, msg.entry),
            };
            renderPanel();
          } else if (msg.type === 'STATUS' && msg.status) {
            state = {
              ...state,
              status: msg.status,
              statusDetail: msg.detail ?? '',
              logs: appendLog(state.logs, `STATUS [${msg.status}]: ${msg.detail ?? '-'}`),
            };
            renderPanel();
          } else if (msg.type === 'STREAM' && msg.chunk) {
            const nextStatus =
              state.status === 'scanning' ? 'answering' : state.status;
            const nextDetail =
              nextStatus === 'answering'
                ? 'Soal dikirim, sedang menerima jawaban...'
                : state.statusDetail;
            const nextStream = state.streamText + msg.chunk;
            let nextLogs = state.logs;
            if (!streamStarted) {
              streamStarted = true;
              nextLogs = appendLog(
                nextLogs,
                `STREAM mulai: ${msg.chunk.replace(/\s+/g, ' ').slice(0, 80)}`,
              );
            }
            state = {
              ...state,
              status: nextStatus,
              statusDetail: nextDetail,
              streamText: nextStream,
              logs: nextLogs,
            };
            renderPanel();
          } else if (msg.type === 'ANSWER' && msg.answer) {
            lastExtracted = msg.extracted;
            let autofillVerified: boolean | null = null;
            let warning = msg.warning ?? null;

            if (state.output.highlightAnswer) {
              applyHighlight(document, msg.answer, msg.extracted?.options ?? []);
            }

            if (state.output.autoClickAnswer) {
              const fillRes = applyAutofill(
                document,
                msg.answer,
                msg.extracted?.options ?? [],
              );
              autofillVerified = fillRes.verified;
              if (!fillRes.verified && fillRes.reason) {
                warning = warning ?? fillRes.reason;
              }
            }

            const ansPreview =
              msg.answer.text ??
              (msg.answer.answers.length
                ? msg.answer.answers.join(', ')
                : msg.answer.answer ?? '');

            state = {
              ...state,
              status: 'done',
              statusDetail: state.autoLoopRunning
                ? 'Jawaban diterapkan. Melanjutkan ke soal berikutnya...'
                : 'Jawaban siap.',
              answer: msg.answer,
              warning,
              autofillVerified,
              logs: appendLog(
                state.logs,
                `ANSWER (${msg.answer.type}, ${Math.round(msg.answer.confidence * 100)}%): "${ansPreview.slice(0, 80)}" | autofill=${autofillVerified}`,
              ),
            };
            renderPanel();

            if (state.autoLoopRunning) {
              const nextSel = msg.extracted?.nextSelector;
              autoNextTimer = window.setTimeout(() => {
                autoNextTimer = null;
                if (!state.autoLoopRunning) return;
                const clicked = clickNextButton(document, nextSel);
                if (!clicked) {
                  state = {
                    ...state,
                    autoLoopRunning: false,
                    statusDetail: 'Loop selesai (tombol Next tidak ditemukan).',
                    logs: appendLog(state.logs, 'Auto loop selesai: tombol Next tidak ditemukan.'),
                  };
                  renderPanel();
                } else {
                  // Fallback in case SPA updates without triggering watcher immediately
                  autoNextTimer = window.setTimeout(() => {
                    autoNextTimer = null;
                    if (state.autoLoopRunning && state.status === 'done') {
                      startSolve();
                    }
                  }, 1800);
                }
              }, 900);
            }
          } else if (msg.type === 'MANUAL_FALLBACK') {
            state = {
              ...state,
              autoLoopRunning: false,
              status: 'manual',
              statusDetail: 'Mode manual: klik elemen soal di halaman.',
              error: msg.error ?? null,
              logs: appendLog(state.logs, `MANUAL_FALLBACK: ${msg.error ?? '-'}`),
            };
            renderPanel();
            enableManualPicker();
          } else if (msg.type === 'ERROR') {
            state = {
              ...state,
              autoLoopRunning: false,
              status: 'error',
              statusDetail: 'Terjadi kesalahan.',
              error: msg.error ?? 'Error tidak diketahui.',
              logs: appendLog(state.logs, `ERROR: ${msg.error ?? 'Error tidak diketahui.'}`),
            };
            renderPanel();
          }
        },
      );

      port.postMessage({
        type: 'RUN_SOLVE',
        fingerprint: fp,
        initialSnapshot: snap,
      });
    };

    const watcher = createNavigationWatcher({
      doc: document,
      win: window,
      getQuestionText: () => lastExtracted?.question ?? '',
      onQuestionChanged: (reason) => {
        if (!isExtensionActive) return;
        const isSolving =
          state.status === 'scanning' ||
          state.status === 'learning' ||
          state.status === 'answering';
        if (isSolving && reason === 'mutation') {
          return;
        }
        if (autoNextTimer !== null) {
          window.clearTimeout(autoNextTimer);
          autoNextTimer = null;
        }
        activePort?.disconnect();
        if (state.autoLoopRunning || state.autoScan) {
          startSolve();
        } else {
          clearHighlights(document);
          state = {
            ...state,
            status: 'idle',
            statusDetail: 'Soal baru terdeteksi. Klik Sparkles untuk menjawab.',
            answer: null,
            error: null,
            warning: null,
            autofillVerified: null,
          };
          renderPanel();
        }
      },
    });

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.altKey && !e.ctrlKey && !e.metaKey && e.key.toLowerCase() === 's') {
        e.preventDefault();
        persistUiPref(floatingPos, !floatingHidden);
        renderPanel();
      }
    };
    window.addEventListener('keydown', onKeyDown);

    chrome.runtime.onMessage.addListener(
      (
        msg: { type: string; payload?: unknown },
        _sender,
        sendResponse,
      ) => {
        if (msg.type === 'TOGGLE_FLOATING_VISIBILITY') {
          persistUiPref(floatingPos, !floatingHidden);
          renderPanel();
          sendResponse({ hidden: floatingHidden });
          return false;
        }
        if (msg.type === 'SPA_NAVIGATED') {
          watcher.notifyExternalSpaNav();
          return false;
        }
        if (msg.type === 'TOOL_DOM_SNAPSHOT') {
          const p = (msg.payload ?? {}) as { rootSelector?: string; maxLength?: number };
          sendResponse(getCleanDomSnapshot(document, p));
          return false;
        }
        if (msg.type === 'TOOL_TEST_SELECTORS') {
          const p = msg.payload as {
            question: string;
            options?: string;
            next?: string;
            media?: string;
            type?: 'single_choice' | 'multi_choice' | 'short_text' | 'essay' | 'image_based';
          };
          const extracted = extractWithSelectors(document, {
            question: [p.question],
            options: p.options ? [p.options] : undefined,
            next: p.next ? [p.next] : undefined,
            media: p.media ? [p.media] : undefined,
            type: p.type,
          });
          const expected =
            p.type && p.type !== 'image_based' ? p.type : undefined;
          const validation = validateExtraction(extracted, expected);
          sendResponse({
            extracted,
            valid: validation.valid,
            reasons: validation.reasons,
          });
          return false;
        }
        if (msg.type === 'TOOL_EXTRACT_SKILL') {
          const skill = msg.payload as Skill;
          sendResponse(executeSkillExtraction(document, skill));
          return false;
        }
        if (msg.type === 'TOOL_GET_RECT') {
          const { selector } = (msg.payload ?? {}) as { selector?: string };
          const el = selector ? document.querySelector(selector) : null;
          if (!el) {
            sendResponse(null);
            return false;
          }
          const rect = el.getBoundingClientRect();
          sendResponse({
            x: rect.left,
            y: rect.top,
            width: rect.width,
            height: rect.height,
            devicePixelRatio: window.devicePixelRatio || 1,
          });
          return false;
        }
        return false;
      },
    );

    const onStorageChanged = (
      changes: Record<string, chrome.storage.StorageChange>,
      areaName: string,
    ) => {
      if (areaName !== 'local') return;
      if (changes[UI_PREF_KEY]?.newValue) {
        const nextUi = changes[UI_PREF_KEY].newValue as {
          pos?: FloatingPos;
          hidden?: boolean;
        };
        if (nextUi.pos) floatingPos = nextUi.pos;
        if (typeof nextUi.hidden === 'boolean') floatingHidden = nextUi.hidden;
        renderPanel();
      }
      if (changes[SETTINGS_KEY]?.newValue) {
        void chrome.runtime
          .sendMessage({ type: 'GET_PUBLIC_SETTINGS' })
          .then((pub: PublicSettings | null) => {
            if (!pub) return;
            const prevActive = isExtensionActive;
            isExtensionActive = pub.enabled && !checkHostExcluded(pub.excludedHosts);
            hideFloatingFull = Boolean(pub.hideFloatingFull);

            const sp = pub.siteProfiles?.[host];
            const nextOutput = sp?.output ?? pub.output ?? { ...DEFAULT_OUTPUT_PREFERENCES };
            const nextMode = sp?.nextMode ?? pub.nextMode ?? 'manual';

            isDark = computeIsDark(pub.theme);
            initialShowConsole = Boolean(import.meta.env?.DEV || pub.debug);

            if (!isExtensionActive && prevActive) {
              if (autoNextTimer !== null) {
                window.clearTimeout(autoNextTimer);
                autoNextTimer = null;
              }
              activePort?.disconnect();
              activePort = null;
              pickerCleanup?.();
              clearHighlights(document);
            }

            const prevHighlight = state.output.highlightAnswer;
            state = {
              ...state,
              providerLabel: pub.providerLabel ?? state.providerLabel,
              outputMode: sp?.outputMode ?? state.outputMode,
              output: nextOutput,
              nextMode,
              autoScan: pub.autoScan,
              autoLoopRunning:
                !isExtensionActive || nextMode === 'manual' ? false : state.autoLoopRunning,
            };
            if (prevHighlight && !nextOutput.highlightAnswer) {
              clearHighlights(document);
            }
            renderPanel();
          })
          .catch(() => {});
      }
    };
    chrome.storage.onChanged.addListener(onStorageChanged);

    const ui = await createShadowRootUi(ctx, {
      name: 'answer-agent-panel',
      position: 'inline',
      anchor: 'body',
      onMount(container, shadow) {
        containerEl = container;
        shadowHostEl = shadow.host as HTMLElement;
        renderPanel();
        return container;
      },
      onRemove(container) {
        if (autoNextTimer !== null) window.clearTimeout(autoNextTimer);
        window.removeEventListener('keydown', onKeyDown);
        chrome.storage.onChanged.removeListener(onStorageChanged);
        watcher.dispose();
        pickerCleanup?.();
        activePort?.disconnect();
        if (container) render(null, container);
        containerEl = null;
        shadowHostEl = null;
      },
    });

    ui.mount();
  },
});
