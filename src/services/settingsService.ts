import type { ImplementationId, UiSettings } from '@/types';
import type { SettingsService } from './contracts';

const STORAGE_KEY = 'storage-efficiency-model:settings:v1';

const DEFAULTS: UiSettings = {
  lastRoute: '/',
  chartVariables: ['X1', 'X2', 'X3', 'X4'],
  showModelNotice: true,
  activeImplementation: 1,
};

function normalize(raw: unknown): UiSettings {
  if (!raw || typeof raw !== 'object') return { ...DEFAULTS };
  const value = raw as Partial<UiSettings>;
  const active = typeof value.activeImplementation === 'number' ? value.activeImplementation : 1;
  const activeImplementation = (active >= 1 && active <= 5 ? active : 1) as ImplementationId;
  return {
    lastRoute: typeof value.lastRoute === 'string' ? value.lastRoute : DEFAULTS.lastRoute,
    chartVariables: Array.isArray(value.chartVariables)
      ? value.chartVariables.filter((item): item is string => typeof item === 'string')
      : [...DEFAULTS.chartVariables],
    showModelNotice: typeof value.showModelNotice === 'boolean' ? value.showModelNotice : true,
    activeImplementation,
  };
}

/**
 * Настройки интерфейса в LocalStorage: последний раздел, выбранные ряды графика,
 * активная реализация. Хранятся только небольшие значения — результаты расчётов живут
 * в IndexedDB (storageService).
 */
export const settingsService: SettingsService = {
  load(): UiSettings {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return { ...DEFAULTS };
      return normalize(JSON.parse(raw));
    } catch {
      return { ...DEFAULTS };
    }
  },

  save(settings: UiSettings): void {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
    } catch {
      // LocalStorage может быть недоступен (приватный режим) — настройки не критичны.
    }
  },

  reset(): UiSettings {
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // см. выше
    }
    return { ...DEFAULTS };
  },
};
