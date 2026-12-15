import { h } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import {
  ChevronLeft,
  Copy,
  EyeOff,
  GripVertical,
  Highlighter,
  Minimize2,
  MousePointerClick,
  PanelRightOpen,
  Play,
  RefreshCw,
  Settings,
  Sparkles,
  Square,
  Terminal,
  Trash2,
  Type,
  X,
} from 'lucide-preact';
import type { NextMode, OutputPreferences, PanelState } from '../shared/types';

export interface FloatingPos {
  right: number;
  top: number;
}

export interface FloatingPanelProps {
  state: PanelState;
  isDark?: boolean;
  initialExpanded?: boolean;
  initialShowConsole?: boolean;
  hidden?: boolean;
  initialPos?: FloatingPos;
  onPosChange?: (pos: FloatingPos) => void;
  onToggleHidden?: (hidden: boolean) => void;
  onRescan: () => void;
  onStopAutoLoop?: () => void;
  onCopy: () => void;
  onAutofill: () => void;
  onToggleNextMode: () => void;
  onToggleOutputPref: (key: keyof OutputPreferences) => void;
  onCycleOutputMode?: () => void;
  onToggleAutoScan: () => void;
  onOpenOptions: () => void;
  onClearLogs?: () => void;
}

const STATUS_LABELS: Record<PanelState['status'], { label: string; color: string }> = {
  idle: { label: 'Siap', color: 'bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-200' },
  scanning: { label: 'Memindai', color: 'bg-sky-100 text-sky-800 dark:bg-sky-900 dark:text-sky-200' },
  learning: { label: 'Belajar', color: 'bg-amber-100 text-amber-800 dark:bg-amber-900 dark:text-amber-200' },
  answering: { label: 'Menjawab', color: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-900 dark:text-indigo-200' },
  done: { label: 'Selesai', color: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900 dark:text-emerald-200' },
  error: { label: 'Error', color: 'bg-rose-100 text-rose-800 dark:bg-rose-900 dark:text-rose-200' },
  manual: { label: 'Manual', color: 'bg-purple-100 text-purple-800 dark:bg-purple-900 dark:text-purple-200' },
};

const NEXT_MODE_LABELS: Record<NextMode, string> = {
  manual: 'Manual',
  auto: 'Otomatis',
};

function DebugConsoleBox({
  logs,
  compact = false,
  onClearLogs,
  onClose,
}: {
  logs: string[];
  compact?: boolean;
  onClearLogs?: () => void;
  onClose?: () => void;
}) {
  return (
    <section
      aria-label="Debug Console"
      class={`${
        compact ? 'w-80 p-2.5 shadow-2xl' : 'p-2'
      } rounded-xl border border-slate-700 bg-slate-950 text-[11px] text-slate-100`}
    >
      <div class="mb-1.5 flex items-center justify-between gap-2 border-b border-slate-800 pb-1">
        <div class="flex items-center gap-1.5 font-mono font-semibold text-emerald-400">
          <Terminal size={12} />
          <span>Debug Console</span>
          <span class="rounded bg-slate-800 px-1 py-0.5 text-[10px] text-slate-300">
            {logs.length}
          </span>
        </div>
        <div class="flex items-center gap-1">
          <button
            type="button"
            onClick={() => {
              const text = logs.join('\n');
              if (text) void navigator.clipboard?.writeText(text);
            }}
            aria-label="Salin log"
            title="Salin semua log"
            class="rounded p-0.5 text-slate-400 hover:bg-slate-800 hover:text-slate-200"
          >
            <Copy size={12} />
          </button>
          {onClearLogs && (
            <button
              type="button"
              onClick={onClearLogs}
              aria-label="Bersihkan log"
              title="Bersihkan log"
              class="rounded p-0.5 text-slate-400 hover:bg-slate-800 hover:text-slate-200"
            >
              <Trash2 size={12} />
            </button>
          )}
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup Debug Console"
              class="rounded p-0.5 text-slate-400 hover:bg-slate-800 hover:text-slate-200"
            >
              <X size={12} />
            </button>
          )}
        </div>
      </div>
      <div
        class={`${
          compact ? 'max-h-44' : 'max-h-36'
        } overflow-y-auto font-mono text-[10px] leading-relaxed whitespace-pre-wrap break-words text-emerald-300`}
      >
        {logs.length > 0 ? (
          logs.map((line, i) => (
            <div key={i} class="border-b border-slate-900/80 py-0.5">
              {line}
            </div>
          ))
        ) : (
          <div class="text-slate-500">Belum ada log. Klik Sparkles untuk memulai.</div>
        )}
      </div>
    </section>
  );
}

export function FloatingPanel({
  state,
  isDark = false,
  initialExpanded = false,
  initialShowConsole = false,
  hidden = false,
  initialPos,
  onPosChange,
  onToggleHidden,
  onRescan,
  onStopAutoLoop,
  onCopy,
  onAutofill,
  onToggleNextMode,
  onToggleOutputPref,
  onOpenOptions,
  onClearLogs,
}: FloatingPanelProps) {
  const [expanded, setExpanded] = useState(initialExpanded);
  const [showConsole, setShowConsole] = useState(initialShowConsole);
  const [toastDismissed, setToastDismissed] = useState(false);
  const [pos, setPos] = useState<FloatingPos>(initialPos ?? { right: 20, top: 24 });
  const dragRef = useRef<{
    startX: number;
    startY: number;
    origRight: number;
    origTop: number;
    moved: boolean;
  } | null>(null);
  const posRef = useRef(pos);
  posRef.current = pos;

  useEffect(() => {
    if (initialPos) setPos(initialPos);
  }, [initialPos?.right, initialPos?.top]);

  // Reset toast dismissal when a new answer, error, or active/manual/loop status arrives
  useEffect(() => {
    if (
      state.answer ||
      state.error ||
      state.autoLoopRunning ||
      state.status === 'scanning' ||
      state.status === 'learning' ||
      state.status === 'answering' ||
      state.status === 'manual'
    ) {
      setToastDismissed(false);
    }
  }, [state.answer, state.error, state.autoLoopRunning, state.status]);

  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      if (!dragRef.current) return;
      const dx = e.clientX - dragRef.current.startX;
      const dy = e.clientY - dragRef.current.startY;
      if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
        dragRef.current.moved = true;
      }
      const nextPos = {
        right: Math.max(8, dragRef.current.origRight - dx),
        top: Math.max(8, dragRef.current.origTop + dy),
      };
      setPos(nextPos);
    };
    const onUp = () => {
      if (dragRef.current?.moved) {
        onPosChange?.(posRef.current);
      }
      dragRef.current = null;
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [onPosChange]);

  const startDrag = (e: MouseEvent, allowOnButton = false) => {
    if (e.button !== 0) return;
    if (!allowOnButton && (e.target as HTMLElement).closest('button')) return;
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origRight: pos.right,
      origTop: pos.top,
      moved: false,
    };
  };

  const badge = STATUS_LABELS[state.status];
  const isBusy =
    state.status === 'scanning' ||
    state.status === 'learning' ||
    state.status === 'answering';

  const answerText = state.answer
    ? state.answer.text ??
    (state.answer.answers.length > 0
      ? state.answer.answers.join(', ')
      : state.answer.answer ?? '')
    : '';

  // Edge-docked hidden tab
  if (hidden) {
    return (
      <div
        class={isDark ? 'dark' : ''}
        style={{
          position: 'fixed',
          right: '0px',
          top: `${pos.top}px`,
          zIndex: 2147483647,
        }}
      >
        <button
          type="button"
          onClick={() => onToggleHidden?.(false)}
          aria-label="Tampilkan tombol Answer Agent"
          title="Tampilkan Answer Agent (Alt+S)"
          class="flex h-14 w-6 items-center justify-center rounded-l-xl border border-r-0 border-slate-200 bg-white/95 text-indigo-600 shadow-lg backdrop-blur hover:w-8 hover:bg-indigo-50 focus:outline-none focus:ring-2 focus:ring-indigo-500 dark:border-slate-700 dark:bg-slate-900/95 dark:text-indigo-400 dark:hover:bg-slate-800 transition-all"
        >
          <ChevronLeft size={16} />
        </button>
      </div>
    );
  }

  return (
    <div
      class={isDark ? 'dark' : ''}
      style={{
        position: 'fixed',
        right: `${pos.right}px`,
        top: `${pos.top}px`,
        zIndex: 2147483647,
      }}
    >
      {!expanded ? (
        <div class="relative flex flex-col items-end gap-2">
          <div class="group relative flex items-center gap-1 rounded-full border border-slate-200 bg-white/95 p-1 shadow-xl backdrop-blur dark:border-slate-700 dark:bg-slate-900/95">
            {/* Dedicated Drag Handle */}
            <div
              role="button"
              tabIndex={0}
              onMouseDown={(e) => startDrag(e, true)}
              aria-label="Geser posisi tombol"
              title="Drag untuk memindahkan posisi"
              class="flex h-9 w-5 cursor-grab active:cursor-grabbing items-center justify-center rounded-full text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800 dark:hover:text-slate-300"
            >
              <GripVertical size={14} />
            </div>

            {/* Main Sparkles Click Button */}
            <button
              type="button"
              onClick={() => {
                if (state.autoLoopRunning) {
                  onStopAutoLoop?.();
                } else {
                  onRescan();
                }
              }}
              onContextMenu={(e) => {
                e.preventDefault();
                setExpanded(true);
              }}
              aria-label={
                state.autoLoopRunning
                  ? 'Hentikan loop otomatis Answer Agent'
                  : 'Jawab soal dengan Answer Agent'
              }
              title={
                state.autoLoopRunning
                  ? 'Klik untuk hentikan loop otomatis • Klik kanan untuk panel'
                  : `Klik: Jawab (${NEXT_MODE_LABELS[state.nextMode]}) • Klik kanan: Panel`
              }
              class={`flex h-10 w-10 items-center justify-center rounded-full border shadow-sm transition-transform hover:scale-105 focus:outline-none focus:ring-2 focus:ring-indigo-500 ${state.autoLoopRunning
                ? 'border-rose-400 bg-rose-600 text-white animate-pulse'
                : isBusy
                  ? 'border-indigo-400 bg-indigo-600 text-white animate-pulse'
                  : state.status === 'error'
                    ? 'border-rose-400 bg-rose-600 text-white'
                    : state.status === 'done'
                      ? 'border-emerald-400 bg-emerald-600 text-white'
                      : 'border-indigo-100 bg-indigo-50 text-indigo-600 dark:border-slate-700 dark:bg-slate-800 dark:text-indigo-400'
                }`}
            >
              {state.autoLoopRunning ? (
                <Square size={16} />
              ) : (
                <Sparkles
                  size={18}
                  class={isBusy ? 'animate-spin aa-spin' : ''}
                  style={isBusy ? { animation: 'aa-spin 1s linear infinite' } : undefined}
                />
              )}
            </button>

            {/* Small inline status text when auto-loop or busy */}
            {(state.autoLoopRunning || isBusy) && (
              <span
                class={`max-w-[110px] truncate px-1 text-[11px] font-medium ${state.autoLoopRunning
                  ? 'text-rose-600 dark:text-rose-400'
                  : 'text-indigo-600 dark:text-indigo-400'
                  }`}
              >
                {state.autoLoopRunning ? 'Loop aktif' : 'Dikerjakan...'}
              </span>
            )}

            {/* Panel, Console & Hide buttons */}
            <div class="flex items-center gap-0.5 pr-0.5">
              <button
                type="button"
                onClick={() => setShowConsole((v) => !v)}
                aria-label="Toggle Debug Console"
                title="Debug Console"
                class={`flex h-6 w-6 items-center justify-center rounded-full focus:outline-none focus:ring-2 focus:ring-indigo-500 ${
                  showConsole
                    ? 'bg-slate-900 text-emerald-400 dark:bg-emerald-950 dark:text-emerald-300'
                    : 'text-slate-500 hover:bg-slate-100 hover:text-slate-700 dark:text-slate-400 dark:hover:bg-slate-800'
                }`}
              >
                <Terminal size={12} />
              </button>
              <div class="flex flex-col gap-0.5">
                <button
                  type="button"
                  onClick={() => setExpanded(true)}
                  aria-label="Buka panel Answer Agent"
                  title="Buka panel & pengaturan"
                  class="flex h-5 w-5 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100 hover:text-slate-700 dark:text-slate-400 dark:hover:bg-slate-800"
                >
                  <PanelRightOpen size={12} />
                </button>
                <button
                  type="button"
                  onClick={() => onToggleHidden?.(true)}
                  aria-label="Sembunyikan tombol"
                  title="Sembunyikan ke tepi layar (Alt+S)"
                  class="flex h-5 w-5 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100 hover:text-slate-700 dark:text-slate-400 dark:hover:bg-slate-800"
                >
                  <EyeOff size={12} />
                </button>
              </div>
            </div>
          </div>

          {/* Floating Status, Streaming & Answer Box */}
          {!toastDismissed &&
            (isBusy ||
              state.autoLoopRunning ||
              state.status === 'manual' ||
              Boolean(state.error) ||
              Boolean(state.answer && state.output.showAnswerText)) && (
              <div
                role="status"
                aria-live="polite"
                class="w-72 rounded-xl border border-slate-200 bg-white/95 p-2.5 text-xs text-slate-900 shadow-xl backdrop-blur dark:border-slate-700 dark:bg-slate-900/95 dark:text-slate-100"
              >
                <div class="mb-1.5 flex items-center justify-between gap-2">
                  <div class="flex items-center gap-1.5 min-w-0">
                    <span class={`rounded-full px-1.5 py-0.5 text-[10px] font-medium ${badge.color}`}>
                      {badge.label}
                    </span>
                    {isBusy && (
                      <RefreshCw
                        size={11}
                        aria-hidden="true"
                        class="shrink-0 animate-spin text-indigo-600 dark:text-indigo-400"
                      />
                    )}
                    {state.autoLoopRunning && (
                      <span class="inline-flex items-center gap-1 rounded-full bg-rose-100 px-1.5 py-0.5 text-[10px] font-medium text-rose-700 dark:bg-rose-900/60 dark:text-rose-200">
                        <span class="h-1.5 w-1.5 rounded-full bg-rose-500 animate-ping" />
                        Loop Otomatis
                      </span>
                    )}
                    {state.nextMode === 'manual' &&
                      !state.autoLoopRunning &&
                      state.status !== 'manual' && (
                        <span class="rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                          Manual
                        </span>
                      )}
                  </div>
                  <div class="flex items-center gap-1">
                    {!isBusy && answerText && (
                      <button
                        type="button"
                        onClick={onCopy}
                        aria-label="Salin jawaban"
                        class="rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
                      >
                        <Copy size={12} />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setToastDismissed(true)}
                      aria-label="Tutup ringkasan"
                      class="rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
                    >
                      <X size={12} />
                    </button>
                  </div>
                </div>

                {isBusy ? (
                  <div class="space-y-1.5">
                    <p class="font-medium text-slate-700 dark:text-slate-200">
                      {state.statusDetail || 'Soal sedang dikirim & dijawab...'}
                    </p>
                    {state.streamText && state.output.showAnswerText && (
                      <div class="max-h-28 overflow-y-auto rounded-lg border border-slate-200 bg-slate-50 p-2 text-[11px] whitespace-pre-wrap text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                        {state.streamText}
                      </div>
                    )}
                  </div>
                ) : state.status === 'manual' ? (
                  <div class="space-y-1">
                    <p class="text-slate-700 dark:text-slate-200">
                      {state.statusDetail || 'Mode manual: klik elemen soal di halaman.'}
                    </p>
                    {state.error && (
                      <p class="text-rose-600 dark:text-rose-400">{state.error}</p>
                    )}
                  </div>
                ) : state.error ? (
                  <p class="text-rose-600 dark:text-rose-400">{state.error}</p>
                ) : (
                  <div class="space-y-1">
                    {state.autoLoopRunning && (
                      <p class="text-[11px] font-medium text-rose-600 dark:text-rose-400">
                        {state.statusDetail || 'Loop otomatis sedang berjalan...'}
                      </p>
                    )}
                    {state.answer && state.output.showAnswerText && (
                      <>
                        <div class="font-semibold break-words">{answerText || '—'}</div>
                        <div class="text-[11px] text-slate-500 dark:text-slate-400">
                          Keyakinan {Math.round(state.answer.confidence * 100)}%
                        </div>
                        {state.answer.explanation && (
                          <p class="max-h-24 overflow-y-auto text-[11px] text-slate-600 dark:text-slate-300">
                            {state.answer.explanation}
                          </p>
                        )}
                        {state.autofillVerified === false && (
                          <p class="text-[11px] text-amber-700 dark:text-amber-300">
                            Autofill tidak terverifikasi; salin manual.
                          </p>
                        )}
                      </>
                    )}
                  </div>
                )}
              </div>
            )}
          {/* Compact Debug Console */}
          {showConsole && (
            <DebugConsoleBox
              logs={state.logs ?? []}
              compact
              onClearLogs={onClearLogs}
              onClose={() => setShowConsole(false)}
            />
          )}
        </div>
      ) : (
        <section
          aria-label="Panel Answer Agent"
          class="w-[340px] rounded-xl border border-slate-200 bg-white text-slate-900 shadow-2xl dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
        >
          <header
            onMouseDown={(e) => startDrag(e, false)}
            class="flex cursor-move items-center justify-between gap-2 border-b border-slate-200 px-3 py-2 dark:border-slate-700"
          >
            <div class="flex items-center gap-1.5 min-w-0">
              <Sparkles
                size={15}
                class={`shrink-0 text-indigo-600 dark:text-indigo-400 ${
                  isBusy ? 'animate-spin aa-spin' : ''
                }`}
                style={isBusy ? { animation: 'aa-spin 1s linear infinite' } : undefined}
              />
              <span class="text-sm font-semibold tracking-tight truncate">Answer Agent</span>
              <span class={`rounded-full px-2 py-0.5 text-xs font-medium ${badge.color}`}>
                {badge.label}
              </span>
            </div>
            <div class="flex items-center gap-1">
              <span
                class="max-w-[90px] truncate rounded bg-slate-100 px-1.5 py-0.5 text-xs text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                title={`Provider aktif: ${state.providerLabel}`}
              >
                {state.providerLabel}
              </span>
              <button
                type="button"
                onClick={() => onToggleHidden?.(true)}
                aria-label="Sembunyikan ke tepi layar"
                title="Sembunyikan ke tepi layar (Alt+S)"
                class="rounded p-1 text-slate-500 hover:bg-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500 dark:text-slate-400 dark:hover:bg-slate-800"
              >
                <EyeOff size={14} />
              </button>
              <button
                type="button"
                onClick={() => setExpanded(false)}
                aria-label="Kecilkan ke tombol Sparkles"
                title="Kecilkan ke tombol Sparkles"
                class="rounded p-1 text-slate-500 hover:bg-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500 dark:text-slate-400 dark:hover:bg-slate-800"
              >
                <Minimize2 size={14} />
              </button>
            </div>
          </header>

          <div class="space-y-3 p-3 text-sm">
            {/* Quick Mode & Output Toggles */}
            <div class="flex flex-wrap items-center justify-between gap-1.5 rounded-lg border border-slate-200 bg-slate-50 p-2 text-xs dark:border-slate-700 dark:bg-slate-800/70">
              <button
                type="button"
                onClick={onToggleNextMode}
                title="Ganti mode navigasi soal (Manual / Otomatis)"
                class={`inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium transition-colors ${state.nextMode === 'auto'
                  ? 'bg-indigo-600 text-white'
                  : 'bg-white text-slate-700 border border-slate-300 dark:bg-slate-900 dark:text-slate-200 dark:border-slate-600'
                  }`}
              >
                <Play size={11} />
                Next: {NEXT_MODE_LABELS[state.nextMode]}
              </button>

              <div class="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => onToggleOutputPref('highlightAnswer')}
                  title="Highlight jawaban di halaman"
                  class={`inline-flex items-center gap-1 rounded px-1.5 py-1 ${state.output.highlightAnswer
                    ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-200'
                    : 'text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700'
                    }`}
                >
                  <Highlighter size={12} />
                  <span>Highlight</span>
                </button>
                <button
                  type="button"
                  onClick={() => onToggleOutputPref('autoClickAnswer')}
                  title="Klik/isi jawaban otomatis"
                  class={`inline-flex items-center gap-1 rounded px-1.5 py-1 ${state.output.autoClickAnswer
                    ? 'bg-sky-100 text-sky-800 dark:bg-sky-900/60 dark:text-sky-200'
                    : 'text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700'
                    }`}
                >
                  <MousePointerClick size={12} />
                  <span>Klik</span>
                </button>
                <button
                  type="button"
                  onClick={() => onToggleOutputPref('showAnswerText')}
                  title="Tampilkan teks jawaban"
                  class={`inline-flex items-center gap-1 rounded px-1.5 py-1 ${state.output.showAnswerText
                    ? 'bg-violet-100 text-violet-800 dark:bg-violet-900/60 dark:text-violet-200'
                    : 'text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700'
                    }`}
                >
                  <Type size={12} />
                  <span>Teks</span>
                </button>
              </div>
            </div>

            {state.statusDetail && (
              <p class="text-xs text-slate-500 dark:text-slate-400">{state.statusDetail}</p>
            )}

            {state.warning && (
              <div
                role="status"
                class="rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-2 text-xs text-amber-900 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-200"
              >
                {state.warning}
              </div>
            )}

            {state.error && (
              <div
                role="alert"
                class="rounded-lg border border-rose-300 bg-rose-50 px-2.5 py-2 text-xs text-rose-900 dark:border-rose-700 dark:bg-rose-950 dark:text-rose-200"
              >
                {state.error}
              </div>
            )}

            {state.streamText && !state.answer && state.output.showAnswerText && (
              <div class="max-h-36 overflow-y-auto rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-xs whitespace-pre-wrap dark:border-slate-700 dark:bg-slate-800">
                {state.streamText}
              </div>
            )}

            {state.answer && state.output.showAnswerText && (
              <div class="space-y-1.5 rounded-lg border border-slate-200 bg-slate-50 p-2.5 dark:border-slate-700 dark:bg-slate-800">
                <div class="flex items-center justify-between gap-2">
                  <span class="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Jawaban ({state.answer.type})
                  </span>
                  <span class="text-xs font-medium text-emerald-700 dark:text-emerald-300">
                    Keyakinan {Math.round(state.answer.confidence * 100)}%
                  </span>
                </div>
                <div class="text-sm font-semibold break-words">{answerText || '—'}</div>
                {state.answer.explanation && (
                  <p class="text-xs text-slate-600 dark:text-slate-300">
                    {state.answer.explanation}
                  </p>
                )}
                {state.autofillVerified === false && (
                  <p class="text-xs text-amber-700 dark:text-amber-300">
                    Autofill tidak terverifikasi di halaman; gunakan salin manual.
                  </p>
                )}
              </div>
            )}

            <div class="flex flex-wrap items-center gap-1.5 pt-1">
              {state.autoLoopRunning ||
              state.status === 'scanning' ||
              state.status === 'learning' ||
              state.status === 'answering' ? (
                <button
                  type="button"
                  onClick={() => onStopAutoLoop?.()}
                  class="inline-flex items-center gap-1 rounded-md bg-rose-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-rose-700 focus:outline-none focus:ring-2 focus:ring-rose-500"
                >
                  <Square size={12} />
                  Hentikan
                </button>
              ) : state.status === 'idle' ? (
                <button
                  type="button"
                  onClick={onRescan}
                  class="inline-flex items-center gap-1 rounded-md bg-indigo-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  <Play size={12} />
                  Mulai Jawab
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onRescan}
                  class="inline-flex items-center gap-1 rounded-md bg-indigo-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  <RefreshCw size={12} />
                  Scan ulang
                </button>
              )}
              <button
                type="button"
                onClick={onCopy}
                disabled={!answerText}
                class="inline-flex items-center gap-1 rounded-md border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-40 focus:outline-none focus:ring-2 focus:ring-indigo-500 dark:border-slate-600 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Copy size={12} />
                Salin
              </button>
              <button
                type="button"
                onClick={onAutofill}
                disabled={!state.answer}
                class="inline-flex items-center gap-1 rounded-md border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-40 focus:outline-none focus:ring-2 focus:ring-indigo-500 dark:border-slate-600 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <MousePointerClick size={12} />
                Autofill
              </button>
              <button
                type="button"
                onClick={() => setShowConsole((v) => !v)}
                aria-label="Toggle Debug Console"
                class={`inline-flex items-center gap-1 rounded-md border px-2 py-1.5 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-indigo-500 ${
                  showConsole
                    ? 'border-emerald-600 bg-slate-900 text-emerald-400'
                    : 'border-slate-300 text-slate-700 hover:bg-slate-100 dark:border-slate-600 dark:text-slate-200 dark:hover:bg-slate-800'
                }`}
              >
                <Terminal size={12} />
                Console
              </button>
              <button
                type="button"
                onClick={onOpenOptions}
                class="ml-auto inline-flex items-center gap-1 rounded-md px-2 py-1.5 text-xs text-slate-500 hover:bg-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500 dark:text-slate-400 dark:hover:bg-slate-800"
              >
                <Settings size={12} />
                Pengaturan
              </button>
            </div>

            {showConsole && (
              <DebugConsoleBox
                logs={state.logs ?? []}
                onClearLogs={onClearLogs}
              />
            )}
          </div>
        </section>
      )}
    </div>
  );
}
