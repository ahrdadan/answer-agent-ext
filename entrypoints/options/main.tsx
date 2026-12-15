import '../../src/ui/tailwind.css';
import { h, render } from 'preact';
import {
  BehaviorSection,
  DeveloperSection,
  SitesAndSkillsSection,
  TransportSection,
} from '../../src/ui/SettingsSections';
import { useSettingsState } from '../../src/ui/useSettingsState';

function OptionsApp() {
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

  return (
    <main class="mx-auto max-w-3xl space-y-6 p-6 text-sm">
      <header class="flex items-center justify-between border-b border-slate-200 pb-4 dark:border-slate-800">
        <div>
          <h1 class="text-xl font-bold">Pengaturan Answer Agent</h1>
          <p class="text-xs text-slate-500 dark:text-slate-400">
            Konfigurasi transport LLM, pengecualian situs, dan manajemen skill.
          </p>
        </div>
        {statusMsg && (
          <span class="rounded-md bg-emerald-100 px-2.5 py-1 text-xs font-medium text-emerald-800 dark:bg-emerald-900 dark:text-emerald-200">
            {statusMsg}
          </span>
        )}
      </header>

      <TransportSection
        settings={settings}
        onChangeDraft={setSettings}
        onPersist={persist}
      />

      <BehaviorSection settings={settings} onPersist={persist} />

      <SitesAndSkillsSection
        settings={settings}
        skills={skills}
        cacheCount={cacheCount}
        newHost={newHost}
        onNewHostChange={setNewHost}
        onPersist={persist}
        onExportSkills={() => void handleExport()}
        onImportSkills={(e) => void handleImport(e)}
        onClearData={async (req) => {
          await handleClearData(req);
        }}
        onDeleteSkill={(id) => void handleDeleteSkill(id)}
      />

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
      />
    </main>
  );
}

const root = document.getElementById('app');
if (root) render(h(OptionsApp, {}), root);
