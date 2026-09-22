import type { HistoryEntry } from '../types';

const HISTORY_CAP = 10;

function historyKey(tool: string): string {
  return `preflight.history.${tool}`;
}

export function loadHistory<T>(tool: string): HistoryEntry<T>[] {
  try {
    const raw = localStorage.getItem(historyKey(tool));
    return raw ? (JSON.parse(raw) as HistoryEntry<T>[]) : [];
  } catch {
    return [];
  }
}

export function addHistoryEntry<T>(tool: string, entry: HistoryEntry<T>): HistoryEntry<T>[] {
  const entries = [entry, ...loadHistory<T>(tool)].slice(0, HISTORY_CAP);
  try {
    localStorage.setItem(historyKey(tool), JSON.stringify(entries));
  } catch {
    // Storage full or unavailable — non-fatal, the run's results still show.
  }
  return entries;
}

export const ALL_TOOLS = ['cross-browser', 'broken-links', 'security', 'dns', 'tracking', 'sitemap'] as const;

export function clearAllHistory(): void {
  for (const tool of ALL_TOOLS) {
    localStorage.removeItem(historyKey(tool));
  }
}

// --- Settings (mirrors the macOS app's Settings > Defaults) ---

export type ViewportOption = 'desktop' | 'mobile' | 'both';

const SETTINGS_KEY = 'preflight.settings';

interface Settings {
  defaultViewport: ViewportOption;
  defaultMaxPages: number;
}

const DEFAULT_SETTINGS: Settings = { defaultViewport: 'both', defaultMaxPages: 50 };

export function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    return { ...DEFAULT_SETTINGS, ...(JSON.parse(raw) as Partial<Settings>) };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(settings: Settings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Non-fatal.
  }
}
