import { describe, it, expect, vi, beforeEach } from 'vitest';
import { h, render } from 'preact';
import { DEFAULT_OUTPUT_PREFERENCES, DEFAULT_SETTINGS, type ExtensionSettings } from '../src/shared/types';
import type { Skill } from '../src/skills/schema';

const memorySkills = new Map<string, Skill>();
const memoryCache = new Map<string, { key: string; host?: string }>();
let storageStore: Record<string, unknown> = {};

vi.mock('../src/storage/db', () => ({
  getAllSkills: vi.fn(async () => Array.from(memorySkills.values())),
  deleteSkillsByHost: vi.fn(async (host: string) => {
    const target = host.trim().toLowerCase();
    let count = 0;
    for (const [id, sk] of memorySkills.entries()) {
      if (sk.match.host.toLowerCase() === target) {
        memorySkills.delete(id);
        count++;
      }
    }
    return count;
  }),
  clearAllSkills: vi.fn(async () => {
    memorySkills.clear();
  }),
  getAnswerCacheCount: vi.fn(async (host?: string) => {
    if (!host) return memoryCache.size;
    const target = host.trim().toLowerCase();
    return Array.from(memoryCache.values()).filter((e) => e.host?.toLowerCase() === target).length;
  }),
  clearAnswerCacheByHost: vi.fn(async (host: string) => {
    const target = host.trim().toLowerCase();
    let count = 0;
    for (const [k, v] of memoryCache.entries()) {
      if (v.host?.toLowerCase() === target) {
        memoryCache.delete(k);
        count++;
      }
    }
    return count;
  }),
  clearAnswerCache: vi.fn(async () => {
    memoryCache.clear();
  }),
}));

import { collectKnownHosts, executeClearData } from '../src/storage/clearData';
import { SitesAndSkillsSection } from '../src/ui/SettingsSections';

function makeSkill(host: string, idSuffix = '1'): Skill {
  return {
    id: `${host}|/quiz|sig${idSuffix}`,
    match: { host, pathPattern: '/quiz', signature: `sig${idSuffix}` },
    extract: {
      question: ['.q'],
      options: ['.opt'],
      type: 'single_choice',
      next: [],
      media: { strategy: 'image_src', selector: '' },
    },
    fill: { strategy: 'click', target: '' },
    output: 'both',
    stats: { success: 2, fail: 0, lastUsed: 100 },
    version: 1,
  };
}

function makeSettings(overrides: Partial<ExtensionSettings> = {}): ExtensionSettings {
  return {
    ...DEFAULT_SETTINGS,
    output: { ...DEFAULT_OUTPUT_PREFERENCES },
    api: { ...DEFAULT_SETTINGS.api, apiKey: 'sk-test-secret' },
    siteProfiles: {
      'quiz.example.com': { host: 'quiz.example.com', outputMode: 'both', autoNext: true },
      'other.example.com': { host: 'other.example.com', outputMode: 'display', autoNext: false },
    },
    ...overrides,
  };
}

function flushUi(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

describe('Clear Data (Site & Global)', () => {
  beforeEach(() => {
    memorySkills.clear();
    memoryCache.clear();
    storageStore = {
      answer_agent_settings: makeSettings(),
      answer_agent_floating_ui: { pos: { right: 20, top: 24 }, hidden: false },
    };

    (globalThis as unknown as { chrome: unknown }).chrome = {
      storage: {
        local: {
          get: vi.fn(async (key: string) => ({ [key]: storageStore[key] })),
          set: vi.fn(async (obj: Record<string, unknown>) => {
            Object.assign(storageStore, obj);
          }),
          remove: vi.fn(async (key: string) => {
            delete storageStore[key];
          }),
        },
      },
    };
  });

  it('collects unique sorted known hosts from skills, profiles, and currentHost', () => {
    const hosts = collectKnownHosts(
      makeSettings(),
      [makeSkill('alpha.edu'), makeSkill('quiz.example.com')],
      'Current.EDU',
    );
    expect(hosts).toEqual(['alpha.edu', 'current.edu', 'other.example.com', 'quiz.example.com']);
  });

  it('clears only selected categories for target host in site mode', async () => {
    memorySkills.set('s1', makeSkill('quiz.example.com', '1'));
    memorySkills.set('s2', makeSkill('other.example.com', '2'));
    memoryCache.set('c1', { key: 'c1', host: 'quiz.example.com' });
    memoryCache.set('c2', { key: 'c2', host: 'other.example.com' });
    memoryCache.set('c_legacy', { key: 'c_legacy' });

    const res = await executeClearData({
      scope: 'site',
      host: 'Quiz.Example.com',
      categories: { skills: true, cache: true, siteProfiles: false },
    });

    expect(res).toEqual({
      scope: 'site',
      host: 'quiz.example.com',
      skillsDeleted: 1,
      cacheDeleted: 1,
      siteProfilesCleared: 0,
      settingsReset: false,
    });
    expect(memorySkills.has('s1')).toBe(false);
    expect(memorySkills.has('s2')).toBe(true);
    expect(memoryCache.has('c1')).toBe(false);
    expect(memoryCache.has('c2')).toBe(true);
    expect(memoryCache.has('c_legacy')).toBe(true);

    const savedSettings = storageStore.answer_agent_settings as ExtensionSettings;
    expect(savedSettings.siteProfiles['quiz.example.com']).toBeDefined();
    expect(savedSettings.api.apiKey).toBe('sk-test-secret');
  });

  it('clears site profile when siteProfiles is enabled in site mode', async () => {
    const res = await executeClearData({
      scope: 'site',
      host: 'quiz.example.com',
      categories: { skills: false, cache: false, siteProfiles: true },
    });

    expect(res.siteProfilesCleared).toBe(1);
    const savedSettings = storageStore.answer_agent_settings as ExtensionSettings;
    expect(savedSettings.siteProfiles['quiz.example.com']).toBeUndefined();
    expect(savedSettings.siteProfiles['other.example.com']).toBeDefined();
  });

  it('throws if site mode is called without host', async () => {
    await expect(
      executeClearData({
        scope: 'site',
        host: '   ',
        categories: { skills: true, cache: true, siteProfiles: true },
      }),
    ).rejects.toThrow();
  });

  it('clears global learning data while preserving API key when settingsAndKeys is false', async () => {
    memorySkills.set('s1', makeSkill('quiz.example.com', '1'));
    memorySkills.set('s2', makeSkill('other.example.com', '2'));
    memoryCache.set('c1', { key: 'c1', host: 'quiz.example.com' });
    memoryCache.set('c2', { key: 'c2' });

    const res = await executeClearData({
      scope: 'global',
      categories: { skills: true, cache: true, siteProfiles: true, settingsAndKeys: false },
    });

    expect(res).toEqual({
      scope: 'global',
      skillsDeleted: 2,
      cacheDeleted: 2,
      siteProfilesCleared: 2,
      settingsReset: false,
    });
    const savedSettings = storageStore.answer_agent_settings as ExtensionSettings;
    expect(savedSettings.siteProfiles).toEqual({});
    expect(savedSettings.api.apiKey).toBe('sk-test-secret');
    expect(storageStore.answer_agent_floating_ui).toBeDefined();
  });

  it('performs full factory reset when settingsAndKeys is true in global mode', async () => {
    memorySkills.set('s1', makeSkill('quiz.example.com', '1'));
    memoryCache.set('c1', { key: 'c1', host: 'quiz.example.com' });

    const res = await executeClearData({
      scope: 'global',
      categories: { skills: true, cache: true, siteProfiles: true, settingsAndKeys: true },
    });

    expect(res.settingsReset).toBe(true);
    expect(res.siteProfilesCleared).toBe(2);
    const savedSettings = storageStore.answer_agent_settings as ExtensionSettings;
    expect(savedSettings.api.apiKey).toBe('');
    expect(savedSettings.siteProfiles).toEqual({});
    expect(storageStore.answer_agent_floating_ui).toBeUndefined();
  });

  it('renders 2-mode Clear Data UI with 2-step inline confirmation', async () => {
    const container = document.createElement('div');
    const onClearData = vi.fn();
    const settings = makeSettings();
    const skills = [makeSkill('quiz.example.com')];

    render(
      h(SitesAndSkillsSection, {
        settings,
        skills,
        cacheCount: 3,
        currentHost: 'quiz.example.com',
        newHost: '',
        onNewHostChange: vi.fn(),
        onPersist: vi.fn(),
        onExportSkills: vi.fn(),
        onImportSkills: vi.fn(),
        onClearData,
        onDeleteSkill: vi.fn(),
      }),
      container,
    );

    expect(container.textContent).toContain('Clear Data (Sebagian / Global)');
    expect(container.textContent).toContain('1 skill · 3 cache jawaban · 2 profil situs');

    // Step 1: Click initial trigger -> opens confirmation, does not clear yet
    const openConfirmBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Clear Data Situs Ini...'),
    );
    expect(openConfirmBtn).toBeDefined();
    openConfirmBtn?.click();
    await flushUi();

    expect(onClearData).not.toHaveBeenCalled();
    expect(container.textContent).toContain('Konfirmasi hapus data terpilih untuk situs "quiz.example.com"?');

    // Step 2: Confirm clear in site mode
    const confirmBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Konfirmasi Hapus'),
    );
    confirmBtn?.click();
    await flushUi();

    expect(onClearData).toHaveBeenCalledWith({
      scope: 'site',
      host: 'quiz.example.com',
      categories: { skills: true, cache: true, siteProfiles: true },
    });

    // Switch to global mode and test Factory Reset checkbox
    const globalTabBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Global (Semua Data)'),
    );
    globalTabBtn?.click();
    await flushUi();

    const factoryCheckbox = Array.from(container.querySelectorAll('label')).find((l) =>
      l.textContent?.includes('Factory Reset'),
    )?.querySelector('input[type="checkbox"]') as HTMLInputElement | null;
    expect(factoryCheckbox).not.toBeNull();
    factoryCheckbox!.checked = true;
    factoryCheckbox!.dispatchEvent(new Event('change', { bubbles: true }));
    await flushUi();

    const openGlobalBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Clear Data Global...'),
    );
    openGlobalBtn?.click();
    await flushUi();

    expect(container.textContent).toContain('Konfirmasi Factory Reset Global');
    const confirmGlobalBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Konfirmasi Hapus'),
    );
    confirmGlobalBtn?.click();
    await flushUi();

    expect(onClearData).toHaveBeenLastCalledWith({
      scope: 'global',
      host: undefined,
      categories: { skills: true, cache: true, siteProfiles: true, settingsAndKeys: true },
    });
  });
});
