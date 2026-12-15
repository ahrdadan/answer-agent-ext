import { describe, it, expect, vi } from 'vitest';
import { h, render } from 'preact';
import { FloatingPanel } from '../src/ui/FloatingPanel';
import { DEFAULT_OUTPUT_PREFERENCES, type PanelState } from '../src/shared/types';

function makeState(overrides: Partial<PanelState> = {}): PanelState {
  return {
    status: 'done',
    statusDetail: 'Skill cocok',
    providerLabel: 'API',
    outputMode: 'both',
    output: { ...DEFAULT_OUTPUT_PREFERENCES },
    nextMode: 'manual',
    autoLoopRunning: false,
    autoScan: false,
    streamText: '',
    answer: {
      type: 'single_choice',
      answer: 'B',
      answers: ['B'],
      text: null,
      confidence: 0.92,
      explanation: 'Ibu kota Indonesia adalah Jakarta.',
    },
    error: null,
    warning: null,
    autofillVerified: true,
    ...overrides,
  };
}

describe('FloatingPanel', () => {
  it('renders expanded panel with status, answer, confidence, and action buttons', () => {
    const container = document.createElement('div');
    render(
      h(FloatingPanel, {
        state: makeState(),
        initialExpanded: true,
        onRescan: vi.fn(),
        onCopy: vi.fn(),
        onAutofill: vi.fn(),
        onToggleNextMode: vi.fn(),
        onToggleOutputPref: vi.fn(),
        onToggleAutoScan: vi.fn(),
        onOpenOptions: vi.fn(),
      }),
      container,
    );

    expect(container.textContent).toContain('Answer Agent');
    expect(container.textContent).toContain('Selesai');
    expect(container.textContent).toContain('Keyakinan 92%');
    expect(container.textContent).toContain('Ibu kota Indonesia adalah Jakarta.');
    expect(container.textContent).toContain('Scan ulang');
    expect(container.textContent).toContain('Next: Manual');
  });

  it('renders compact Sparkles FAB by default and edge-dock when hidden', () => {
    const container = document.createElement('div');
    const onRescan = vi.fn();
    render(
      h(FloatingPanel, {
        state: makeState({ answer: null, status: 'idle' }),
        onRescan,
        onCopy: vi.fn(),
        onAutofill: vi.fn(),
        onToggleNextMode: vi.fn(),
        onToggleOutputPref: vi.fn(),
        onToggleAutoScan: vi.fn(),
        onOpenOptions: vi.fn(),
      }),
      container,
    );

    const fab = container.querySelector('button[aria-label="Jawab soal dengan Answer Agent"]') as HTMLButtonElement | null;
    expect(fab).not.toBeNull();
    fab?.click();
    expect(onRescan).toHaveBeenCalledTimes(1);

    const onToggleHidden = vi.fn();
    render(
      h(FloatingPanel, {
        state: makeState(),
        hidden: true,
        onToggleHidden,
        onRescan,
        onCopy: vi.fn(),
        onAutofill: vi.fn(),
        onToggleNextMode: vi.fn(),
        onToggleOutputPref: vi.fn(),
        onToggleAutoScan: vi.fn(),
        onOpenOptions: vi.fn(),
      }),
      container,
    );

    const dockBtn = container.querySelector('button[aria-label="Tampilkan tombol Answer Agent"]') as HTMLButtonElement | null;
    expect(dockBtn).not.toBeNull();
    dockBtn?.click();
    expect(onToggleHidden).toHaveBeenCalledWith(false);
  });

  it('shows floating progress indicator and streaming text in compact manual mode', () => {
    const container = document.createElement('div');
    render(
      h(FloatingPanel, {
        state: makeState({
          status: 'answering',
          statusDetail: 'Soal dikirim, sedang dijawab...',
          nextMode: 'manual',
          answer: null,
          streamText: 'Jawaban sementara: B',
        }),
        onRescan: vi.fn(),
        onCopy: vi.fn(),
        onAutofill: vi.fn(),
        onToggleNextMode: vi.fn(),
        onToggleOutputPref: vi.fn(),
        onToggleAutoScan: vi.fn(),
        onOpenOptions: vi.fn(),
      }),
      container,
    );

    const statusBox = container.querySelector('[role="status"]');
    expect(statusBox).not.toBeNull();
    expect(statusBox?.textContent).toContain('Menjawab');
    expect(statusBox?.textContent).toContain('Manual');
    expect(statusBox?.textContent).toContain('Soal dikirim, sedang dijawab...');
    expect(statusBox?.textContent).toContain('Jawaban sementara: B');

    const fab = container.querySelector('button[aria-label="Jawab soal dengan Answer Agent"]');
    const sparklesSvg = fab?.querySelector('svg');
    expect(sparklesSvg?.getAttribute('class')).toContain('aa-spin');
  });

  it('shows floating manual instruction box and floating answer box with explanation', () => {
    const container = document.createElement('div');
    render(
      h(FloatingPanel, {
        state: makeState({
          status: 'manual',
          statusDetail: 'Mode manual: klik elemen soal di halaman.',
          answer: null,
        }),
        onRescan: vi.fn(),
        onCopy: vi.fn(),
        onAutofill: vi.fn(),
        onToggleNextMode: vi.fn(),
        onToggleOutputPref: vi.fn(),
        onToggleAutoScan: vi.fn(),
        onOpenOptions: vi.fn(),
      }),
      container,
    );

    expect(container.querySelector('[role="status"]')?.textContent).toContain(
      'Mode manual: klik elemen soal di halaman.',
    );

    render(
      h(FloatingPanel, {
        state: makeState(),
        onRescan: vi.fn(),
        onCopy: vi.fn(),
        onAutofill: vi.fn(),
        onToggleNextMode: vi.fn(),
        onToggleOutputPref: vi.fn(),
        onToggleAutoScan: vi.fn(),
        onOpenOptions: vi.fn(),
      }),
      container,
    );

    const answerBox = container.querySelector('[role="status"]');
    expect(answerBox?.textContent).toContain('Selesai');
    expect(answerBox?.textContent).toContain('B');
    expect(answerBox?.textContent).toContain('Keyakinan 92%');
    expect(answerBox?.textContent).toContain('Ibu kota Indonesia adalah Jakarta.');
  });

  it('shows small loop indicator text on pill and floating box during auto loop', () => {
    const container = document.createElement('div');
    render(
      h(FloatingPanel, {
        state: makeState({
          status: 'done',
          nextMode: 'auto',
          autoLoopRunning: true,
          statusDetail: 'Jawaban diterapkan. Melanjutkan ke soal berikutnya...',
        }),
        onRescan: vi.fn(),
        onStopAutoLoop: vi.fn(),
        onCopy: vi.fn(),
        onAutofill: vi.fn(),
        onToggleNextMode: vi.fn(),
        onToggleOutputPref: vi.fn(),
        onToggleAutoScan: vi.fn(),
        onOpenOptions: vi.fn(),
      }),
      container,
    );

    expect(container.textContent).toContain('Loop aktif');
    const statusBox = container.querySelector('[role="status"]');
    expect(statusBox?.textContent).toContain('Loop Otomatis');
    expect(statusBox?.textContent).toContain(
      'Jawaban diterapkan. Melanjutkan ke soal berikutnya...',
    );
  });

  it('toggles and displays Debug Console logs with clear action', async () => {
    const container = document.createElement('div');
    const onClearLogs = vi.fn();
    render(
      h(FloatingPanel, {
        state: makeState({
          logs: [
            '[06:18:01] RUN_SOLVE (mode=manual, host=example.com)',
            '[06:18:02] STATUS [answering]: Soal dikirim, sedang dijawab...',
          ],
        }),
        onRescan: vi.fn(),
        onCopy: vi.fn(),
        onAutofill: vi.fn(),
        onToggleNextMode: vi.fn(),
        onToggleOutputPref: vi.fn(),
        onToggleAutoScan: vi.fn(),
        onOpenOptions: vi.fn(),
        onClearLogs,
      }),
      container,
    );

    const toggleBtn = container.querySelector(
      'button[aria-label="Toggle Debug Console"]',
    ) as HTMLButtonElement | null;
    expect(toggleBtn).not.toBeNull();
    toggleBtn?.click();
    await new Promise((r) => setTimeout(r, 0));

    const consoleBox = container.querySelector('section[aria-label="Debug Console"]');
    expect(consoleBox).not.toBeNull();
    expect(consoleBox?.textContent).toContain('RUN_SOLVE (mode=manual, host=example.com)');
    expect(consoleBox?.textContent).toContain('Soal dikirim, sedang dijawab...');

    const clearBtn = consoleBox?.querySelector(
      'button[aria-label="Bersihkan log"]',
    ) as HTMLButtonElement | null;
    clearBtn?.click();
    expect(onClearLogs).toHaveBeenCalledTimes(1);
  });

  it('opens Debug Console automatically when initialShowConsole is true', () => {
    const container = document.createElement('div');
    render(
      h(FloatingPanel, {
        state: makeState({
          logs: ['[06:21:00] Start send to endpoint: POST https://api.openai.com/v1/chat/completions'],
        }),
        initialShowConsole: true,
        onRescan: vi.fn(),
        onCopy: vi.fn(),
        onAutofill: vi.fn(),
        onToggleNextMode: vi.fn(),
        onToggleOutputPref: vi.fn(),
        onToggleAutoScan: vi.fn(),
        onOpenOptions: vi.fn(),
      }),
      container,
    );

    const consoleBox = container.querySelector('section[aria-label="Debug Console"]');
    expect(consoleBox).not.toBeNull();
    expect(consoleBox?.textContent).toContain('Start send to endpoint: POST');
  });
});
