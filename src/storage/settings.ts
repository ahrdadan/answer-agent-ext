import {
  DEFAULT_OUTPUT_PREFERENCES,
  DEFAULT_SETTINGS,
  type ExtensionSettings,
  type NextMode,
  type OutputMode,
  type OutputPreferences,
} from '../shared/types';

const SETTINGS_KEY = 'answer_agent_settings';

export async function getSettings(): Promise<ExtensionSettings> {
  const res = await chrome.storage.local.get(SETTINGS_KEY);
  const stored = res[SETTINGS_KEY] as Partial<ExtensionSettings> | undefined;
  if (!stored) return { ...DEFAULT_SETTINGS, output: { ...DEFAULT_OUTPUT_PREFERENCES } };
  return {
    ...DEFAULT_SETTINGS,
    ...stored,
    hideFloatingFull: Boolean(stored.hideFloatingFull),
    output: { ...DEFAULT_OUTPUT_PREFERENCES, ...stored.output },
    api: { ...DEFAULT_SETTINGS.api, ...stored.api },
    webchat: { ...DEFAULT_SETTINGS.webchat, ...stored.webchat },
    excludedHosts: Array.isArray(stored.excludedHosts) ? stored.excludedHosts : [],
    siteProfiles: stored.siteProfiles ?? {},
  };
}

export async function saveSettings(settings: ExtensionSettings): Promise<void> {
  await chrome.storage.local.set({ [SETTINGS_KEY]: settings });
}

export async function updateSiteOutputMode(host: string, outputMode: OutputMode): Promise<ExtensionSettings> {
  const settings = await getSettings();
  const existing = settings.siteProfiles[host] ?? {
    host,
    outputMode: 'both',
    autoNext: false,
  };
  settings.siteProfiles[host] = { ...existing, outputMode };
  await saveSettings(settings);
  return settings;
}

export async function updateSiteOutputPreferences(
  host: string,
  output: OutputPreferences,
): Promise<ExtensionSettings> {
  const settings = await getSettings();
  const existing = settings.siteProfiles[host] ?? {
    host,
    outputMode: 'both',
    autoNext: settings.nextMode === 'auto',
  };
  settings.siteProfiles[host] = { ...existing, output };
  await saveSettings(settings);
  return settings;
}

export async function updateSiteNextMode(
  host: string,
  nextMode: NextMode,
): Promise<ExtensionSettings> {
  const settings = await getSettings();
  const existing = settings.siteProfiles[host] ?? {
    host,
    outputMode: 'both',
    autoNext: nextMode === 'auto',
  };
  settings.siteProfiles[host] = { ...existing, nextMode, autoNext: nextMode === 'auto' };
  await saveSettings(settings);
  return settings;
}

export function isHostExcluded(host: string, excludedHosts: string[]): boolean {
  const h = host.toLowerCase();
  return excludedHosts.some((pattern) => {
    const p = pattern.trim().toLowerCase();
    if (!p) return false;
    return h === p || h.endsWith(`.${p}`);
  });
}

/**
 * Strips API key before sending settings summary to content scripts.
 */
export function getSafePublicSettings(settings: ExtensionSettings) {
  return {
    enabled: settings.enabled,
    hideFloatingFull: settings.hideFloatingFull,
    autoScan: settings.autoScan,
    nextMode: settings.nextMode,
    output: settings.output,
    debug: settings.debug,
    theme: settings.theme,
    transport: settings.transport,
    providerLabel:
      settings.transport === 'api'
        ? settings.api.model || 'API'
        : `Web: ${settings.webchat.provider}`,
    supportsImages:
      settings.transport === 'api'
        ? settings.api.supportsImages
        : settings.webchat.experimentalImages,
    excludedHosts: settings.excludedHosts,
    siteProfiles: settings.siteProfiles,
  };
}
