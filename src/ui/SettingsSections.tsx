import { h } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import type {
  ExtensionSettings,
  TransportType,
  WebChatProvider,
} from '../shared/types';
import type { Skill } from '../skills/schema';
import {
  collectKnownHosts,
  type ClearDataCategories,
  type ClearDataRequest,
  type ClearDataScope,
} from '../storage/clearData';
import type { AdapterDebugDump } from '../transport/adapters/dumpSchema';

export interface ProviderTabInfo {
  tabId: number;
  provider: WebChatProvider;
  url: string;
}

export interface TransportSectionProps {
  settings: ExtensionSettings;
  onChangeDraft: (next: ExtensionSettings) => void;
  onPersist: (next: ExtensionSettings, msg?: string) => Promise<void> | void;
  compact?: boolean;
}

export function TransportSection({
  settings,
  onChangeDraft,
  onPersist,
  compact = false,
}: TransportSectionProps) {
  const cardClass = compact
    ? 'space-y-3'
    : 'space-y-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900';

  return (
    <section class={cardClass}>
      {!compact && <h2 class="text-base font-semibold">Transport &amp; Provider</h2>}
      <div class={compact ? 'grid gap-2.5 grid-cols-2' : 'grid gap-3 sm:grid-cols-2'}>
        <label class="space-y-1">
          <span class="block text-xs font-medium">Mode Transport</span>
          <select
            value={settings.transport}
            onChange={(e) =>
              void onPersist({
                ...settings,
                transport: (e.target as HTMLSelectElement).value as TransportType,
              })
            }
            class="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
          >
            <option value="api">API (OpenAI-compatible)</option>
            <option value="webchat">Web Chat (Dalam Pengembangan)</option>
          </select>
        </label>
        <label class="space-y-1">
          <span class="block text-xs font-medium">Tema Panel</span>
          <select
            value={settings.theme}
            onChange={(e) =>
              void onPersist({
                ...settings,
                theme: (e.target as HTMLSelectElement).value as ExtensionSettings['theme'],
              })
            }
            class="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
          >
            <option value="system">Ikuti sistem</option>
            <option value="light">Terang</option>
            <option value="dark">Gelap</option>
          </select>
        </label>
      </div>

      {settings.transport === 'api' ? (
        <div class={compact ? 'grid gap-2.5 grid-cols-2' : 'grid gap-3 sm:grid-cols-2'}>
          <label class="space-y-1">
            <span class="block text-xs font-medium">Base URL</span>
            <input
              type="url"
              value={settings.api.baseURL}
              onInput={(e) =>
                onChangeDraft({
                  ...settings,
                  api: { ...settings.api, baseURL: (e.target as HTMLInputElement).value },
                })
              }
              class="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
            />
          </label>
          <label class="space-y-1">
            <span class="block text-xs font-medium">Model</span>
            <input
              type="text"
              value={settings.api.model}
              onInput={(e) =>
                onChangeDraft({
                  ...settings,
                  api: { ...settings.api, model: (e.target as HTMLInputElement).value },
                })
              }
              class="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
            />
          </label>
          <label class="col-span-2 space-y-1">
            <span class="block text-xs font-medium">
              API Key (disimpan lokal, tidak dikirim ke halaman)
            </span>
            <input
              type="password"
              value={settings.api.apiKey}
              onInput={(e) =>
                onChangeDraft({
                  ...settings,
                  api: { ...settings.api, apiKey: (e.target as HTMLInputElement).value },
                })
              }
              class="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
            />
          </label>
          <label class="col-span-2 flex items-center gap-2 text-xs">
            <input
              type="checkbox"
              checked={settings.api.supportsImages}
              onChange={(e) =>
                onChangeDraft({
                  ...settings,
                  api: {
                    ...settings.api,
                    supportsImages: (e.target as HTMLInputElement).checked,
                  },
                })
              }
            />
            Model mendukung input gambar (Vision)
          </label>
          <div class="col-span-2">
            <button
              type="button"
              onClick={() => void onPersist(settings)}
              class="rounded-lg bg-sky-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-sky-700"
            >
              Simpan Konfigurasi API
            </button>
          </div>
        </div>
      ) : (
        <div class="space-y-2.5">
          <div class="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/50 dark:text-amber-200">
            <strong>Dalam Pengembangan:</strong> Transport Web Chat masih bersifat eksperimental dan bergantung pada perubahan DOM provider. Untuk penggunaan stabil, disarankan memakai mode <strong>API</strong>.
          </div>
          <label class="block space-y-1">
            <span class="block text-xs font-medium">Provider Web Chat</span>
            <select
              value={settings.webchat.provider}
              onChange={(e) =>
                void onPersist({
                  ...settings,
                  webchat: {
                    ...settings.webchat,
                    provider: (e.target as HTMLSelectElement).value as WebChatProvider,
                  },
                })
              }
              class="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
            >
              <option value="chatgpt">ChatGPT (chatgpt.com)</option>
              <option value="claude">Claude (claude.ai)</option>
              <option value="gemini">Gemini (gemini.google.com)</option>
              <option value="deepseek">DeepSeek (chat.deepseek.com)</option>
              <option value="perplexity">Perplexity (perplexity.ai)</option>
              <option value="grok">Grok (grok.com)</option>
            </select>
          </label>
          <label class="flex items-center gap-2 text-xs">
            <input
              type="checkbox"
              checked={settings.webchat.experimentalImages}
              onChange={(e) =>
                void onPersist({
                  ...settings,
                  webchat: {
                    ...settings.webchat,
                    experimentalImages: (e.target as HTMLInputElement).checked,
                  },
                })
              }
            />
            Aktifkan upload gambar eksperimental (paste/drop)
          </label>
        </div>
      )}
    </section>
  );
}

export interface BehaviorSectionProps {
  settings: ExtensionSettings;
  onPersist: (next: ExtensionSettings, msg?: string) => Promise<void> | void;
  compact?: boolean;
}

export function BehaviorSection({ settings, onPersist, compact = false }: BehaviorSectionProps) {
  const cardClass = compact
    ? 'space-y-2.5 rounded-lg border border-slate-200 bg-slate-50 p-2.5 dark:border-slate-700 dark:bg-slate-800'
    : 'space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900';

  return (
    <section class={cardClass}>
      <h2 class={compact ? 'text-xs font-semibold' : 'text-base font-semibold'}>
        Perilaku Global (Default)
      </h2>
      <div class={compact ? 'space-y-2' : 'grid gap-3 sm:grid-cols-2'}>
        <label class="block space-y-1">
          <span class="block text-xs font-medium">Mode Navigasi Soal (Next)</span>
          <select
            value={settings.nextMode}
            onChange={(e) =>
              void onPersist({
                ...settings,
                nextMode: (e.target as HTMLSelectElement).value as ExtensionSettings['nextMode'],
              })
            }
            class="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
          >
            <option value="manual">Manual (klik Sparkles per soal)</option>
            <option value="auto">Otomatis (jawab &amp; klik Next terus)</option>
          </select>
        </label>
        <div class="space-y-1">
          <span class="block text-xs font-medium">Aksi Output Jawaban</span>
          <label class="flex items-center gap-2 text-xs">
            <input
              type="checkbox"
              checked={settings.output.highlightAnswer}
              onChange={(e) =>
                void onPersist({
                  ...settings,
                  output: {
                    ...settings.output,
                    highlightAnswer: (e.target as HTMLInputElement).checked,
                  },
                })
              }
            />
            Highlight jawaban di halaman
          </label>
          <label class="flex items-center gap-2 text-xs">
            <input
              type="checkbox"
              checked={settings.output.autoClickAnswer}
              onChange={(e) =>
                void onPersist({
                  ...settings,
                  output: {
                    ...settings.output,
                    autoClickAnswer: (e.target as HTMLInputElement).checked,
                  },
                })
              }
            />
            Klik / isi jawaban otomatis (Autofill)
          </label>
          <label class="flex items-center gap-2 text-xs">
            <input
              type="checkbox"
              checked={settings.output.showAnswerText}
              onChange={(e) =>
                void onPersist({
                  ...settings,
                  output: {
                    ...settings.output,
                    showAnswerText: (e.target as HTMLInputElement).checked,
                  },
                })
              }
            />
            Tampilkan teks jawaban otomatis
          </label>
        </div>
      </div>
    </section>
  );
}

export interface SitesAndSkillsSectionProps {
  settings: ExtensionSettings;
  skills: Skill[];
  cacheCount?: number;
  currentHost?: string;
  newHost: string;
  onNewHostChange: (val: string) => void;
  onPersist: (next: ExtensionSettings, msg?: string) => Promise<void> | void;
  onExportSkills: () => void;
  onImportSkills: (e: Event) => void;
  onClearData: (request: ClearDataRequest) => Promise<void> | void;
  onDeleteSkill: (id: string) => void;
  compact?: boolean;
}

export function SitesAndSkillsSection({
  settings,
  skills,
  cacheCount = 0,
  currentHost = '',
  newHost,
  onNewHostChange,
  onPersist,
  onExportSkills,
  onImportSkills,
  onClearData,
  onDeleteSkill,
  compact = false,
}: SitesAndSkillsSectionProps) {
  const cardClass = compact
    ? 'space-y-2.5 rounded-lg border border-slate-200 bg-slate-50 p-2.5 dark:border-slate-700 dark:bg-slate-800'
    : 'space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900';

  const knownHosts = collectKnownHosts(settings, skills, currentHost);
  const [clearScope, setClearScope] = useState<ClearDataScope>('site');
  const [targetHost, setTargetHost] = useState<string>(currentHost || knownHosts[0] || '');
  const [categories, setCategories] = useState<ClearDataCategories>({
    skills: true,
    cache: true,
    siteProfiles: true,
    settingsAndKeys: false,
  });
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [clearing, setClearing] = useState(false);

  useEffect(() => {
    if (currentHost) {
      setTargetHost((prev) => prev || currentHost);
    } else if (!targetHost && knownHosts[0]) {
      setTargetHost(knownHosts[0]);
    }
  }, [currentHost, knownHosts.length]);

  const hasSelectedCategory =
    categories.skills ||
    categories.cache ||
    categories.siteProfiles ||
    (clearScope === 'global' && Boolean(categories.settingsAndKeys));

  const canTriggerClear =
    hasSelectedCategory && (clearScope === 'global' || targetHost.trim().length > 0);

  const runClear = async () => {
    if (!canTriggerClear || clearing) return;
    setClearing(true);
    try {
      await onClearData({
        scope: clearScope,
        host: clearScope === 'site' ? targetHost.trim().toLowerCase() : undefined,
        categories:
          clearScope === 'site'
            ? {
                skills: categories.skills,
                cache: categories.cache,
                siteProfiles: categories.siteProfiles,
              }
            : categories,
      });
      setConfirmOpen(false);
    } finally {
      setClearing(false);
    }
  };

  return (
    <div class={compact ? 'space-y-3' : 'space-y-6'}>
      <section class={cardClass}>
        <h2 class={compact ? 'text-xs font-semibold' : 'text-base font-semibold'}>
          Daftar Situs Dikecualikan
        </h2>
        <div class="flex gap-2">
          <input
            type="text"
            placeholder="contoh: bank.example.com"
            value={newHost}
            onInput={(e) => onNewHostChange((e.target as HTMLInputElement).value)}
            class="flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
          />
          <button
            type="button"
            onClick={() => {
              const hClean = newHost.trim().toLowerCase();
              if (!hClean || settings.excludedHosts.includes(hClean)) return;
              onNewHostChange('');
              void onPersist({
                ...settings,
                excludedHosts: [...settings.excludedHosts, hClean],
              });
            }}
            class="rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-medium text-white dark:bg-slate-700"
          >
            Tambah
          </button>
        </div>
        <ul class="max-h-28 space-y-1 overflow-y-auto text-xs">
          {settings.excludedHosts.map((host) => (
            <li
              key={host}
              class="flex items-center justify-between rounded bg-white px-2.5 py-1 dark:bg-slate-900"
            >
              <span class="truncate">{host}</span>
              <button
                type="button"
                onClick={() =>
                  void onPersist({
                    ...settings,
                    excludedHosts: settings.excludedHosts.filter((x) => x !== host),
                  })
                }
                class="text-rose-600 hover:underline"
              >
                Hapus
              </button>
            </li>
          ))}
        </ul>
      </section>

      <section class={cardClass}>
        <div class="flex flex-wrap items-center justify-between gap-2">
          <h2 class={compact ? 'text-xs font-semibold' : 'text-base font-semibold'}>
            Manajemen Skill ({skills.length})
          </h2>
          <div class="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={onExportSkills}
              class="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:hover:bg-slate-700"
            >
              Ekspor
            </button>
            <label class="cursor-pointer rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:hover:bg-slate-700">
              Impor
              <input type="file" accept="application/json" class="hidden" onChange={onImportSkills} />
            </label>
          </div>
        </div>
        {skills.length === 0 ? (
          <p class="text-xs text-slate-500 dark:text-slate-400">Belum ada skill tersimpan.</p>
        ) : (
          <ul class="max-h-40 space-y-1.5 overflow-y-auto text-xs">
            {skills.map((s) => (
              <li
                key={s.id}
                class="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white p-2 dark:border-slate-700 dark:bg-slate-900"
              >
                <div class="min-w-0">
                  <div class="truncate font-medium">
                    {s.match.host}
                    {s.match.pathPattern}
                  </div>
                  <div class="text-slate-500 dark:text-slate-400">
                    {s.extract.type} · Sukses: {s.stats.success} · Gagal: {s.stats.fail}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onDeleteSkill(s.id)}
                  class="rounded px-2 py-1 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950"
                >
                  Hapus
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section class={cardClass} aria-label="Clear Data">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 class={compact ? 'text-xs font-semibold' : 'text-base font-semibold'}>
              Clear Data (Sebagian / Global)
            </h2>
            <p class="text-[11px] text-slate-500 dark:text-slate-400">
              Tersimpan: {skills.length} skill · {cacheCount} cache jawaban ·{' '}
              {Object.keys(settings.siteProfiles).length} profil situs
            </p>
          </div>
        </div>

        <div class="grid grid-cols-2 gap-1 rounded-lg bg-slate-200/70 p-1 dark:bg-slate-900">
          <button
            type="button"
            onClick={() => {
              setClearScope('site');
              setConfirmOpen(false);
            }}
            class={`rounded-md px-2 py-1 text-xs font-medium transition-colors ${
              clearScope === 'site'
                ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-white'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
            }`}
          >
            Per Situs (Sebagian)
          </button>
          <button
            type="button"
            onClick={() => {
              setClearScope('global');
              setConfirmOpen(false);
            }}
            class={`rounded-md px-2 py-1 text-xs font-medium transition-colors ${
              clearScope === 'global'
                ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-white'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
            }`}
          >
            Global (Semua Data)
          </button>
        </div>

        {clearScope === 'site' && (
          <div class="space-y-1.5">
            {knownHosts.length > 0 && (
              <select
                aria-label="Pilih host tersimpan"
                value={knownHosts.includes(targetHost) ? targetHost : ''}
                onChange={(e) => {
                  const v = (e.target as HTMLSelectElement).value;
                  if (v) setTargetHost(v);
                  setConfirmOpen(false);
                }}
                class="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
              >
                <option value="">-- Pilih situs tersimpan atau ketik di bawah --</option>
                {knownHosts.map((hName) => (
                  <option key={hName} value={hName}>
                    {hName}
                    {currentHost && hName === currentHost ? ' (tab aktif)' : ''}
                  </option>
                ))}
              </select>
            )}
            <input
              type="text"
              aria-label="Host target clear data"
              placeholder="contoh: quiz.example.com"
              value={targetHost}
              onInput={(e) => {
                setTargetHost((e.target as HTMLInputElement).value);
                setConfirmOpen(false);
              }}
              class="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
            />
          </div>
        )}

        <div class="space-y-1.5 text-xs">
          <span class="block text-[11px] font-medium text-slate-600 dark:text-slate-300">
            Data yang akan dihapus:
          </span>
          <label class="flex items-center gap-2">
            <input
              type="checkbox"
              checked={categories.skills}
              onChange={(e) => {
                setCategories({ ...categories, skills: (e.target as HTMLInputElement).checked });
                setConfirmOpen(false);
              }}
            />
            Skill situs ({clearScope === 'site' ? 'hanya host target' : 'semua skill'})
          </label>
          <label class="flex items-center gap-2">
            <input
              type="checkbox"
              checked={categories.cache}
              onChange={(e) => {
                setCategories({ ...categories, cache: (e.target as HTMLInputElement).checked });
                setConfirmOpen(false);
              }}
            />
            Cache jawaban ({clearScope === 'site' ? 'hanya host target' : 'semua cache'})
          </label>
          <label class="flex items-center gap-2">
            <input
              type="checkbox"
              checked={categories.siteProfiles}
              onChange={(e) => {
                setCategories({
                  ...categories,
                  siteProfiles: (e.target as HTMLInputElement).checked,
                });
                setConfirmOpen(false);
              }}
            />
            Profil &amp; preferensi situs
          </label>
          {clearScope === 'global' && (
            <label class="flex items-center gap-2 text-rose-700 dark:text-rose-300">
              <input
                type="checkbox"
                checked={Boolean(categories.settingsAndKeys)}
                onChange={(e) => {
                  setCategories({
                    ...categories,
                    settingsAndKeys: (e.target as HTMLInputElement).checked,
                  });
                  setConfirmOpen(false);
                }}
              />
              Pengaturan global, API Key &amp; posisi Floating UI (Factory Reset)
            </label>
          )}
        </div>

        {!confirmOpen ? (
          <button
            type="button"
            disabled={!canTriggerClear || clearing}
            onClick={() => setConfirmOpen(true)}
            class="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-rose-700 disabled:opacity-40"
          >
            {clearScope === 'site' ? 'Clear Data Situs Ini...' : 'Clear Data Global...'}
          </button>
        ) : (
          <div class="space-y-2 rounded-lg border border-rose-300 bg-rose-50 p-2.5 text-xs text-rose-900 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-200">
            <p class="font-medium">
              {clearScope === 'site'
                ? `Konfirmasi hapus data terpilih untuk situs "${targetHost.trim().toLowerCase()}"?`
                : categories.settingsAndKeys
                  ? 'Konfirmasi Factory Reset Global (termasuk API Key & pengaturan)?'
                  : 'Konfirmasi hapus data belajar & cache secara global (API Key tetap aman)?'}
            </p>
            <div class="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={clearing}
                onClick={() => void runClear()}
                class="rounded-md bg-rose-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-40"
              >
                {clearing ? 'Menghapus...' : 'Konfirmasi Hapus'}
              </button>
              <button
                type="button"
                disabled={clearing}
                onClick={() => setConfirmOpen(false)}
                class="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
              >
                Batal
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}

export interface DeveloperSectionProps {
  settings: ExtensionSettings;
  providerTab: ProviderTabInfo | null;
  testImageUpload: boolean;
  devBusy: boolean;
  dumpPreview: AdapterDebugDump | null;
  onRefreshProviderTab: () => void;
  onPersist: (next: ExtensionSettings, msg?: string) => Promise<void> | void;
  onTestImageUploadChange: (checked: boolean) => void;
  onRunDebugDump: () => void;
  onRunSelfTest: () => void;
  onClearDumpPreview: () => void;
  onDownloadDumpPreview: () => void;
  compact?: boolean;
}

export function DeveloperSection({
  settings,
  providerTab,
  testImageUpload,
  devBusy,
  dumpPreview,
  onRefreshProviderTab,
  onPersist,
  onTestImageUploadChange,
  onRunDebugDump,
  onRunSelfTest,
  onClearDumpPreview,
  onDownloadDumpPreview,
  compact = false,
}: DeveloperSectionProps) {
  const cardClass = compact
    ? 'space-y-2.5'
    : 'space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900';

  return (
    <section class={cardClass}>
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div>
          {!compact && <h2 class="text-base font-semibold">Developer</h2>}
          <p class="text-xs text-slate-500 dark:text-slate-400">
            Diagnosis selector &amp; uji adapter web chat.
          </p>
        </div>
        <button
          type="button"
          onClick={onRefreshProviderTab}
          class="rounded-lg border border-slate-300 px-2.5 py-1 text-xs hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
        >
          Cek Tab Provider
        </button>
      </div>

      <div class="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800">
        {providerTab ? (
          <span>
            Tab provider terdeteksi: <strong>{providerTab.provider}</strong>
          </span>
        ) : (
          <span class="text-slate-500 dark:text-slate-400">
            Tidak ada tab provider aktif (buka chatgpt.com, claude.ai, gemini.google.com, chat.deepseek.com, perplexity.ai, atau grok.com).
          </span>
        )}
      </div>

      <div class="space-y-1.5 text-xs">
        <label class="flex items-center gap-2">
          <input
            type="checkbox"
            checked={settings.debug}
            onChange={(e) =>
              void onPersist(
                { ...settings, debug: (e.target as HTMLInputElement).checked },
                'Mode debug diperbarui.',
              )
            }
          />
          Aktifkan log debug ke console ([AA:adapter])
        </label>
        <label class="flex items-center gap-2">
          <input
            type="checkbox"
            checked={testImageUpload}
            onChange={(e) => onTestImageUploadChange((e.target as HTMLInputElement).checked)}
          />
          Uji upload gambar (PNG 64x64)
        </label>
      </div>

      <div class="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={!providerTab || devBusy}
          onClick={onRunDebugDump}
          class="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-40"
        >
          Debug Dump (adapter)
        </button>
        <button
          type="button"
          disabled={!providerTab || devBusy}
          onClick={onRunSelfTest}
          class="rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-amber-700 disabled:opacity-40"
        >
          Jalankan Self-Test
        </button>
      </div>

      {dumpPreview && (
        <div class="space-y-2 rounded-lg border border-sky-300 bg-slate-50 p-2.5 dark:border-sky-800 dark:bg-slate-950">
          <div class="flex items-center justify-between gap-2">
            <span class="truncate text-xs font-semibold">
              Pratinjau ({dumpPreview.meta.provider})
            </span>
            <div class="flex gap-1.5">
              <button
                type="button"
                onClick={onClearDumpPreview}
                class="rounded border border-slate-300 px-2.5 py-1 text-xs hover:bg-slate-200 dark:border-slate-700 dark:hover:bg-slate-800"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={onDownloadDumpPreview}
                class="rounded bg-emerald-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-emerald-700"
              >
                Unduh
              </button>
            </div>
          </div>
          <pre class="max-h-48 overflow-auto rounded border border-slate-200 bg-white p-2 text-[11px] dark:border-slate-800 dark:bg-slate-900">
            {JSON.stringify(dumpPreview, null, 2)}
          </pre>
        </div>
      )}
    </section>
  );
}
