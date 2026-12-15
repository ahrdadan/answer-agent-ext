import '../../src/ui/tailwind.css';
import { h, render } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import {
  type NextMode,
  type OutputPreferences,
} from '../../src/shared/types';
import {
  isHostExcluded,
  updateSiteNextMode,
  updateSiteOutputPreferences,
} from '../../src/storage/settings';
import {
  BehaviorSection,
  DeveloperSection,
  SitesAndSkillsSection,
  TransportSection,
} from '../../src/ui/SettingsSections';
import { useSettingsState } from '../../src/ui/useSettingsState';

type PopupTab = 'umum' | 'transport' | 'sites' | 'developer';

function PopupApp() {
  const {
    settings,
    setSettings,
    skills,
    cacheCount,
    newHost,
    setNewHost,
    statusMsg,
    providerTab,
    testImageUpload,
    setTestImageUpload,
    devBusy,
    dumpPreview,
    setDumpPreview,
    refreshProviderTab,
    persist,
    runDebugDump,
    runSelfTest,
    downloadDumpPreview,
    handleExport,
    handleImport,
    handleClearData,
    handleDeleteSkill,
  } = useSettingsState();

  const [tab, setTab] = useState<PopupTab>('umum');
  const [currentHost, setCurrentHost] = useState<string>('');
  const [activeTabId, setActiveTabId] = useState<number | null>(null);

  useEffect(() => {
    void chrome.tabs.query({ active: true, currentWindow: true }).then((tabs) => {
      const active = tabs[0];
      if (active?.id !== undefined) setActiveTabId(active.id);
      const url = active?.url;
      if (url) {
        try {
          setCurrentHost(new URL(url).hostname.toLowerCase());
        } catch {
          // Ignore chrome:// URLs
        }
      }
    });
  }, []);

  const toggleEnabled = async () => {
    await persist({ ...settings, enabled: !settings.enabled }, settings.enabled ? 'Ekstensi dinonaktifkan.' : 'Ekstensi diaktifkan.');
  };

  const toggleExcludeCurrent = async () => {
    if (!currentHost) return;
    const excluded = isHostExcluded(currentHost, settings.excludedHosts);
    const nextHosts = excluded
      ? settings.excludedHosts.filter((h) => h.toLowerCase() !== currentHost)
      : [...settings.excludedHosts, currentHost];
    await persist({ ...settings, excludedHosts: nextHosts });
  };

  const toggleOutputPref = async (key: keyof OutputPreferences) => {
    const current = (currentHost && settings.siteProfiles[currentHost]?.output) || settings.output;
    const nextOutput: OutputPreferences = { ...current, [key]: !current[key] };
    if (currentHost) {
      const updated = await updateSiteOutputPreferences(currentHost, nextOutput);
      setSettings(updated);
    } else {
      await persist({ ...settings, output: nextOutput });
    }
  };

  const changeNextMode = async (mode: NextMode) => {
    if (currentHost) {
      const updated = await updateSiteNextMode(currentHost, mode);
      setSettings(updated);
    } else {
      await persist({ ...settings, nextMode: mode });
    }
  };

  const toggleFloatingButton = async () => {
    if (activeTabId === null) return;
    await chrome.tabs
      .sendMessage(activeTabId, { type: 'TOGGLE_FLOATING_VISIBILITY' })
      .catch(() => {});
  };

  const toggleHideFloatingFull = async () => {
    const next = !settings.hideFloatingFull;
    await persist(
      { ...settings, hideFloatingFull: next },
      next
        ? 'Floating UI disembunyikan penuh di semua tab.'
        : 'Floating UI ditampilkan kembali.',
    );
  };

  const siteOutput = (currentHost && settings.siteProfiles[currentHost]?.output) || settings.output;
  const siteNextMode =
    (currentHost && settings.siteProfiles[currentHost]?.nextMode) || settings.nextMode;
  const hostExcluded = currentHost ? isHostExcluded(currentHost, settings.excludedHosts) : false;

  const tabs: Array<{ id: PopupTab; label: string }> = [
    { id: 'umum', label: 'Umum' },
    { id: 'transport', label: 'Transport' },
    { id: 'sites', label: 'Situs & Skill' },
    { id: 'developer', label: 'Developer' },
  ];

  return (
    <main class="w-[420px] max-h-[580px] overflow-y-auto space-y-3 p-3.5 text-sm">
      <header class="flex items-center justify-between gap-2">
        <div class="min-w-0">
          <div class="flex items-center gap-2">
            <h1 class="text-base font-semibold">Answer Agent</h1>
            <button
              type="button"
              onClick={() => chrome.runtime.openOptionsPage()}
              title="Buka di tab baru"
              class="rounded border border-slate-300 px-1.5 py-0.5 text-[10px] text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              Tab Baru
            </button>
          </div>
          <p class="truncate text-xs text-slate-500 dark:text-slate-400">
            {settings.transport === 'api'
              ? `API: ${settings.api.model}`
              : `WebChat: ${settings.webchat.provider}`}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void toggleEnabled()}
          class={`shrink-0 rounded-full px-3 py-1 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-sky-500 ${
            settings.enabled
              ? 'bg-emerald-600 text-white'
              : 'bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-200'
          }`}
        >
          {settings.enabled ? 'Aktif' : 'Nonaktif'}
        </button>
      </header>

      <nav class="grid grid-cols-4 gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            class={`rounded-md px-2 py-1.5 text-xs font-medium transition-colors ${
              tab === t.id
                ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-white'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
            }`}
          >
            {t.label}
          </button>
        ))}
      </nav>

      {statusMsg && (
        <div class="rounded-md bg-emerald-100 px-2.5 py-1.5 text-xs font-medium text-emerald-800 dark:bg-emerald-900 dark:text-emerald-200">
          {statusMsg}
        </div>
      )}

      {tab === 'umum' && (
        <div class="space-y-3">
          {currentHost && (
            <div class="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-2.5 dark:border-slate-700 dark:bg-slate-800">
              <div class="flex items-center justify-between gap-2">
                <span class="truncate text-xs font-medium">Situs: {currentHost}</span>
                <div class="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setTab('sites')}
                    class="rounded border border-rose-300 bg-white px-2 py-0.5 text-xs text-rose-700 hover:bg-rose-50 dark:border-rose-800 dark:bg-slate-900 dark:text-rose-300 dark:hover:bg-rose-950"
                  >
                    Clear data...
                  </button>
                  <button
                    type="button"
                    onClick={() => void toggleExcludeCurrent()}
                    class="rounded border border-slate-300 bg-white px-2 py-0.5 text-xs hover:bg-slate-100 dark:border-slate-600 dark:bg-slate-900 dark:hover:bg-slate-700"
                  >
                    {hostExcluded ? 'Aktifkan situs' : 'Kecualikan'}
                  </button>
                </div>
              </div>
              <div class="flex items-center justify-between gap-2">
                <span class="text-xs text-slate-500 dark:text-slate-400">Mode Next:</span>
                <select
                  value={siteNextMode}
                  onChange={(e) =>
                    void changeNextMode((e.target as HTMLSelectElement).value as NextMode)
                  }
                  class="rounded border border-slate-300 bg-white px-2 py-1 text-xs dark:border-slate-600 dark:bg-slate-900"
                >
                  <option value="manual">Manual (klik Sparkles)</option>
                  <option value="auto">Otomatis (auto-next)</option>
                </select>
              </div>
              <div class="space-y-1 pt-1 text-xs">
                <label class="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={siteOutput.highlightAnswer}
                    onChange={() => void toggleOutputPref('highlightAnswer')}
                  />
                  Highlight jawaban
                </label>
                <label class="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={siteOutput.autoClickAnswer}
                    onChange={() => void toggleOutputPref('autoClickAnswer')}
                  />
                  Klik / isi otomatis
                </label>
                <label class="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={siteOutput.showAnswerText}
                    onChange={() => void toggleOutputPref('showAnswerText')}
                  />
                  Tampilkan teks jawaban
                </label>
              </div>
            </div>
          )}

          <div class="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => void toggleHideFloatingFull()}
              class={`rounded-lg border px-2.5 py-2 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-sky-500 ${
                settings.hideFloatingFull
                  ? 'border-amber-400 bg-amber-50 text-amber-900 hover:bg-amber-100 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-200'
                  : 'border-slate-300 hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800'
              }`}
            >
              {settings.hideFloatingFull ? 'Tampilkan Floating' : 'Hide Full Floating'}
            </button>
            <button
              type="button"
              disabled={settings.hideFloatingFull}
              onClick={() => void toggleFloatingButton()}
              class="rounded-lg border border-slate-300 px-2.5 py-2 text-xs font-medium hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:hover:bg-slate-800"
            >
              Dock ke Tepi (Alt+S)
            </button>
          </div>

          <BehaviorSection settings={settings} onPersist={persist} compact />
        </div>
      )}

      {tab === 'transport' && (
        <TransportSection
          settings={settings}
          onChangeDraft={setSettings}
          onPersist={persist}
          compact
        />
      )}

      {tab === 'sites' && (
        <SitesAndSkillsSection
          settings={settings}
          skills={skills}
          cacheCount={cacheCount}
          currentHost={currentHost}
          newHost={newHost}
          onNewHostChange={setNewHost}
          onPersist={persist}
          onExportSkills={() => void handleExport()}
          onImportSkills={(e) => void handleImport(e)}
          onClearData={async (req) => {
            await handleClearData(req);
          }}
          onDeleteSkill={(id) => void handleDeleteSkill(id)}
          compact
        />
      )}

      {tab === 'developer' && (
        <DeveloperSection
          settings={settings}
          providerTab={providerTab}
          testImageUpload={testImageUpload}
          devBusy={devBusy}
          dumpPreview={dumpPreview}
          onRefreshProviderTab={() => void refreshProviderTab()}
          onPersist={persist}
          onTestImageUploadChange={setTestImageUpload}
          onRunDebugDump={() => void runDebugDump()}
          onRunSelfTest={() => void runSelfTest()}
          onClearDumpPreview={() => setDumpPreview(null)}
          onDownloadDumpPreview={downloadDumpPreview}
          compact
        />
      )}
    </main>
  );
}

const root = document.getElementById('app');
if (root) render(h(PopupApp, {}), root);
