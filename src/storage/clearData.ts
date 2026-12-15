import { DEFAULT_OUTPUT_PREFERENCES, DEFAULT_SETTINGS } from '../shared/types';
import type { Skill } from '../skills/schema';
import {
  clearAllSkills,
  clearAnswerCache,
  clearAnswerCacheByHost,
  deleteSkillsByHost,
  getAllSkills,
  getAnswerCacheCount,
} from './db';
import { getSettings, saveSettings } from './settings';
import type { ExtensionSettings } from '../shared/types';

export type ClearDataScope = 'site' | 'global';

export interface ClearDataCategories {
  skills: boolean;
  cache: boolean;
  siteProfiles: boolean;
  /** Only applies when scope === 'global'. Resets API key, transport, and floating UI prefs. */
  settingsAndKeys?: boolean;
}

export interface ClearDataRequest {
  scope: ClearDataScope;
  host?: string;
  categories: ClearDataCategories;
}

export interface ClearDataResult {
  scope: ClearDataScope;
  host?: string;
  skillsDeleted: number;
  cacheDeleted: number;
  siteProfilesCleared: number;
  settingsReset: boolean;
}

const UI_PREF_KEY = 'answer_agent_floating_ui';

/**
 * Collects unique known hosts from learned skills and per-site profiles.
 */
export function collectKnownHosts(
  settings: ExtensionSettings,
  skills: Skill[],
  currentHost?: string,
): string[] {
  const hosts = new Set<string>();
  if (currentHost?.trim()) hosts.add(currentHost.trim().toLowerCase());
  for (const s of skills) {
    if (s.match.host) hosts.add(s.match.host.toLowerCase());
  }
  for (const key of Object.keys(settings.siteProfiles)) {
    if (key) hosts.add(key.toLowerCase());
  }
  return Array.from(hosts).sort();
}

/**
 * Executes either partial (per-site) or global data clearing based on selected categories.
 */
export async function executeClearData(request: ClearDataRequest): Promise<ClearDataResult> {
  const { scope, categories } = request;

  if (scope === 'site') {
    const targetHost = request.host?.trim().toLowerCase() ?? '';
    if (!targetHost) {
      throw new Error('Host situs wajib diisi untuk mode clear per situs.');
    }

    let skillsDeleted = 0;
    let cacheDeleted = 0;
    let siteProfilesCleared = 0;

    if (categories.skills) {
      skillsDeleted = await deleteSkillsByHost(targetHost);
    }

    if (categories.cache) {
      cacheDeleted = await clearAnswerCacheByHost(targetHost);
    }

    if (categories.siteProfiles) {
      const settings = await getSettings();
      const nextProfiles = { ...settings.siteProfiles };
      for (const key of Object.keys(nextProfiles)) {
        if (key.toLowerCase() === targetHost) {
          delete nextProfiles[key];
          siteProfilesCleared++;
        }
      }
      if (siteProfilesCleared > 0) {
        await saveSettings({ ...settings, siteProfiles: nextProfiles });
      }
    }

    return {
      scope: 'site',
      host: targetHost,
      skillsDeleted,
      cacheDeleted,
      siteProfilesCleared,
      settingsReset: false,
    };
  }

  // Global mode
  let skillsDeleted = 0;
  let cacheDeleted = 0;
  let siteProfilesCleared = 0;
  let settingsReset = false;

  if (categories.skills) {
    const allSkills = await getAllSkills();
    skillsDeleted = allSkills.length;
    await clearAllSkills();
  }

  if (categories.cache) {
    cacheDeleted = await getAnswerCacheCount();
    await clearAnswerCache();
  }

  if (categories.settingsAndKeys) {
    const settings = await getSettings();
    siteProfilesCleared = Object.keys(settings.siteProfiles).length;
    await saveSettings({
      ...DEFAULT_SETTINGS,
      output: { ...DEFAULT_OUTPUT_PREFERENCES },
    });
    await chrome.storage.local.remove(UI_PREF_KEY).catch(() => {});
    settingsReset = true;
  } else if (categories.siteProfiles) {
    const settings = await getSettings();
    siteProfilesCleared = Object.keys(settings.siteProfiles).length;
    if (siteProfilesCleared > 0) {
      await saveSettings({ ...settings, siteProfiles: {} });
    }
  }

  return {
    scope: 'global',
    skillsDeleted,
    cacheDeleted,
    siteProfilesCleared,
    settingsReset,
  };
}
