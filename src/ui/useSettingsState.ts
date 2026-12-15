import { useCallback, useEffect, useState } from 'preact/hooks';
import {
  DEFAULT_SETTINGS,
  type ExtensionSettings,
  type WebChatProvider,
} from '../shared/types';
import type { Skill } from '../skills/schema';
import {
  deleteSkill,
  exportSkillsJson,
  getAllSkills,
  getAnswerCacheCount,
  importSkillsJson,
} from '../storage/db';
import {
  executeClearData,
  type ClearDataRequest,
  type ClearDataResult,
} from '../storage/clearData';
import { getSettings, saveSettings } from '../storage/settings';
import type { AdapterDebugDump } from '../transport/adapters/dumpSchema';
import type { ProviderTabInfo } from './SettingsSections';

export function useSettingsState() {
  const [settings, setSettings] = useState<ExtensionSettings>(DEFAULT_SETTINGS);
  const [skills, setSkills] = useState<Skill[]>([]);
  const [cacheCount, setCacheCount] = useState(0);
  const [newHost, setNewHost] = useState('');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [providerTab, setProviderTab] = useState<ProviderTabInfo | null>(null);
  const [testImageUpload, setTestImageUpload] = useState(false);
  const [devBusy, setDevBusy] = useState(false);
  const [dumpPreview, setDumpPreview] = useState<AdapterDebugDump | null>(null);

  const refreshProviderTab = useCallback(async () => {
    const found = (await chrome.runtime
      .sendMessage({ type: 'FIND_PROVIDER_TAB' })
      .catch(() => null)) as { tabId: number; provider: WebChatProvider; url: string } | null;
    setProviderTab(found);
  }, []);

  const loadAll = useCallback(async () => {
    const [s, sk, cc] = await Promise.all([
      getSettings(),
      getAllSkills(),
      getAnswerCacheCount(),
      refreshProviderTab(),
    ]);
    setSettings(s);
    setSkills(sk);
    setCacheCount(cc);
  }, [refreshProviderTab]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const persist = async (next: ExtensionSettings, msg = 'Pengaturan disimpan.') => {
    setSettings(next);
    await saveSettings(next);
    setStatusMsg(msg);
  };

  const runDebugDump = async () => {
    if (!providerTab) return;
    setDevBusy(true);
    setStatusMsg(null);
    try {
      const res = (await chrome.runtime.sendMessage({
        type: 'RUN_ADAPTER_DUMP',
        tabId: providerTab.tabId,
      })) as { ok: boolean; dump?: AdapterDebugDump; error?: string };
      if (!res?.ok || !res.dump) {
        setStatusMsg(`Dump gagal: ${res?.error ?? 'tidak ada respons'}`);
      } else {
        setDumpPreview(res.dump);
        setStatusMsg('Pratinjau dump siap diperiksa sebelum diunduh.');
      }
    } finally {
      setDevBusy(false);
    }
  };

  const runSelfTest = async () => {
    if (!providerTab) return;
    setDevBusy(true);
    setStatusMsg('Menjalankan Self-Test di tab provider...');
    try {
      const res = (await chrome.runtime.sendMessage({
        type: 'RUN_ADAPTER_SELF_TEST',
        tabId: providerTab.tabId,
        testImageUpload,
      })) as { ok: boolean; dump?: AdapterDebugDump; error?: string };
      if (!res?.ok || !res.dump) {
        setStatusMsg(`Self-Test gagal: ${res?.error ?? 'tidak ada respons'}`);
      } else {
        setDumpPreview(res.dump);
        setStatusMsg(
          res.dump.selfTest?.allPassed
            ? 'Self-Test selesai: semua langkah PASS.'
            : 'Self-Test selesai: ada langkah yang FAIL (periksa pratinjau).',
        );
      }
    } finally {
      setDevBusy(false);
    }
  };

  const downloadDumpPreview = () => {
    if (!dumpPreview) return;
    const json = JSON.stringify(dumpPreview, null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `adapter-dump-${dumpPreview.meta.provider}-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setDumpPreview(null);
    setStatusMsg('File dump diunduh.');
  };

  const handleExport = async () => {
    const json = await exportSkillsJson();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `answer-agent-skills-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImport = async (e: Event) => {
    const file = (e.target as HTMLInputElement).files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const count = await importSkillsJson(text);
      await loadAll();
      setStatusMsg(`Berhasil mengimpor ${count} skill.`);
    } catch (err) {
      setStatusMsg(`Gagal impor: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const handleClearData = async (request: ClearDataRequest): Promise<ClearDataResult> => {
    const res = await executeClearData(request);
    await loadAll();
    const parts = [
      `${res.skillsDeleted} skill`,
      `${res.cacheDeleted} cache`,
      `${res.siteProfilesCleared} profil situs`,
    ];
    if (res.settingsReset) parts.push('pengaturan & API key direset');
    setStatusMsg(
      res.scope === 'site'
        ? `Data situs ${res.host} dibersihkan (${parts.join(', ')}).`
        : `Data global dibersihkan (${parts.join(', ')}).`,
    );
    return res;
  };

  const handleDeleteSkill = async (id: string) => {
    await deleteSkill(id);
    await loadAll();
  };

  return {
    settings,
    setSettings,
    skills,
    cacheCount,
    newHost,
    setNewHost,
    statusMsg,
    setStatusMsg,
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
  };
}
