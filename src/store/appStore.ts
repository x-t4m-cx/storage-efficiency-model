import { create } from 'zustand';
import type {
  BackupDocument,
  ComputeStatus,
  ImplementationId,
  ImplementationRecord,
  ModelInfo,
  ModelParameters,
  RunRecord,
  SimulationResult,
  UiSettings,
} from '@/types';
import { DEFAULT_PARAMETERS, createDefaultParameters } from '@/constants/modelMetadata';
import { storageService } from '@/services/storageService';
import { computeService } from '@/services/computeService';
import { settingsService } from '@/services/settingsService';

const DEFAULT_SETTINGS: UiSettings = {
  lastRoute: '/',
  chartVariables: ['X1', 'X2', 'X3', 'X4'],
  showModelNotice: true,
  activeImplementation: 1,
};

const IDLE_COMPUTE: ComputeStatus = {
  stage: 'idle',
  message: 'Вычислительное ядро не инициализировано',
  progress: null,
  error: null,
};

export interface RunStatus {
  readonly state: 'idle' | 'running' | 'ok' | 'error';
  readonly message: string;
}

interface AppState {
  bootstrapped: boolean;
  bootstrapError: string | null;

  implementations: Record<ImplementationId, ImplementationRecord>;
  activeImplementationId: ImplementationId;
  results: Partial<Record<ImplementationId, SimulationResult>>;

  computeStatus: ComputeStatus;
  modelInfo: ModelInfo | null;

  runStatus: RunStatus;
  lastComputedAt: string | null;

  settings: UiSettings;
  savedRuns: RunRecord[];

  bootstrap: () => Promise<void>;
  retryCompute: () => Promise<void>;
  setActiveImplementation: (id: ImplementationId) => void;
  updateParameters: (updater: (parameters: ModelParameters) => ModelParameters) => void;
  replaceActiveParameters: (parameters: ModelParameters) => void;
  resetActiveParameters: () => Promise<void>;
  runSimulation: () => Promise<void>;
  cancelSimulation: () => void;
  persistRun: () => Promise<void>;
  setSettings: (patch: Partial<UiSettings>) => void;
  refreshSavedRuns: () => Promise<void>;
  exportBackup: () => Promise<BackupDocument>;
  importBackup: (document: BackupDocument) => Promise<void>;
  clearAllData: () => Promise<void>;
}

function buildImplementation(id: ImplementationId, parameters: ModelParameters = createDefaultParameters()): ImplementationRecord {
  return {
    id,
    name: `Реализация ${id}`,
    parameters,
    updatedAt: new Date().toISOString(),
    lastRunId: null,
  };
}

function emptyImplementations(): Record<ImplementationId, ImplementationRecord> {
  return {
    1: buildImplementation(1),
    2: buildImplementation(2),
    3: buildImplementation(3),
    4: buildImplementation(4),
    5: buildImplementation(5),
  };
}

/** Отложенное сохранение параметров, чтобы не писать в IndexedDB на каждое нажатие клавиши. */
let saveTimer: ReturnType<typeof setTimeout> | null = null;

export const useAppStore = create<AppState>((set, get) => {
  function schedulePersist(record: ImplementationRecord): void {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      void storageService.saveImplementation(record).catch((error: unknown) => {
        set({ bootstrapError: `Не удалось сохранить параметры: ${describeError(error)}` });
      });
    }, 350);
  }

  return {
    bootstrapped: false,
    bootstrapError: null,
    implementations: emptyImplementations(),
    activeImplementationId: 1,
    results: {},
    computeStatus: IDLE_COMPUTE,
    modelInfo: null,
    runStatus: { state: 'idle', message: '' },
    lastComputedAt: null,
    settings: DEFAULT_SETTINGS,
    savedRuns: [],

    async bootstrap() {
      const settings = settingsService.load();
      set({ settings, activeImplementationId: settings.activeImplementation ?? 1 });

      // Подписка на статус вычислительного ядра — интерфейс всегда видит прогресс загрузки.
      computeService.subscribe((status) => set({ computeStatus: status }));

      try {
        await storageService.init();
        const stored = await storageService.listImplementations();
        const implementations = emptyImplementations();
        for (const record of stored) {
          if (record && record.id >= 1 && record.id <= 5) implementations[record.id] = record;
        }
        const savedRuns = await storageService.listRuns();
        set({ bootstrapped: true, implementations, savedRuns });
      } catch (error) {
        // Приложение остаётся работоспособным даже без IndexedDB (например, приватный режим).
        set({
          bootstrapped: true,
          bootstrapError: `Локальное хранилище недоступно: ${describeError(error)}. Данные не будут сохранены между сеансами.`,
        });
      }

      void get()
        .retryCompute()
        .catch(() => {
          /* статус ошибки уже опубликован через subscribe */
        });
    },

    async retryCompute() {
      try {
        await computeService.start();
        const info = await computeService.describe();
        set({ modelInfo: info });
      } catch (error) {
        set({
          computeStatus: {
            stage: 'error',
            message: 'Не удалось запустить вычислительное ядро',
            progress: null,
            error: describeError(error),
          },
        });
        throw error;
      }
    },

    setActiveImplementation(id) {
      set({ activeImplementationId: id });
      get().setSettings({ activeImplementation: id });
    },

    updateParameters(updater) {
      const state = get();
      const current = state.implementations[state.activeImplementationId];
      const nextParameters = updater(current.parameters);
      const record: ImplementationRecord = {
        ...current,
        parameters: nextParameters,
        updatedAt: new Date().toISOString(),
      };
      set({ implementations: { ...state.implementations, [record.id]: record } });
      schedulePersist(record);
    },

    replaceActiveParameters(parameters) {
      const state = get();
      const current = state.implementations[state.activeImplementationId];
      const record: ImplementationRecord = {
        ...current,
        parameters,
        updatedAt: new Date().toISOString(),
      };
      set({ implementations: { ...state.implementations, [record.id]: record } });
      schedulePersist(record);
    },

    async resetActiveParameters() {
      const state = get();
      const id = state.activeImplementationId;
      const record = await storageService.resetImplementation(id);
      set({ implementations: { ...state.implementations, [id]: record } });
    },

    async runSimulation() {
      const state = get();
      const id = state.activeImplementationId;
      const record = state.implementations[id];
      set({ runStatus: { state: 'running', message: 'Выполняется численное интегрирование…' } });

      try {
        await computeService.start();
        const result = await computeService.simulate({
          requestId: `${id}-${Date.now()}`,
          implementationId: id,
          parameters: record.parameters,
        });

        if (result.status === 'ok') {
          set({
            results: { ...get().results, [id]: result },
            runStatus: { state: 'ok', message: result.message },
            lastComputedAt: result.meta?.computedAt ?? new Date().toISOString(),
            computeStatus: { ...get().computeStatus, stage: 'ready', error: null },
          });
        } else {
          set({
            runStatus: { state: 'error', message: result.message },
          });
        }
      } catch (error) {
        set({ runStatus: { state: 'error', message: describeError(error) } });
      }
    },

    cancelSimulation() {
      computeService.cancel();
      set({ runStatus: { state: 'idle', message: 'Расчёт отменён пользователем' } });
    },

    async persistRun() {
      const state = get();
      const id = state.activeImplementationId;
      const result = state.results[id];
      if (!result) return;
      const record = state.implementations[id];
      const run: RunRecord = {
        runId: `${id}-${Date.now()}`,
        implementationId: id,
        savedAt: new Date().toISOString(),
        result,
        parameters: record.parameters,
      };
      await storageService.saveRun(run);
      const updated: ImplementationRecord = { ...record, lastRunId: run.runId };
      await storageService.saveImplementation(updated);
      const savedRuns = await storageService.listRuns();
      set({
        implementations: { ...state.implementations, [id]: updated },
        savedRuns,
        runStatus: { state: 'ok', message: 'Результат сохранён в локальном хранилище' },
      });
    },

    setSettings(patch) {
      const next = { ...get().settings, ...patch };
      set({ settings: next });
      settingsService.save(next);
    },

    async refreshSavedRuns() {
      try {
        set({ savedRuns: await storageService.listRuns() });
      } catch {
        // Нет доступа к IndexedDB — список остаётся прежним.
      }
    },

    async exportBackup() {
      return storageService.exportBackup();
    },

    async importBackup(document) {
      await storageService.importBackup(document);
      await get().bootstrap();
    },

    async clearAllData() {
      await storageService.clearAll();
      set({
        implementations: emptyImplementations(),
        results: {},
        savedRuns: [],
        activeImplementationId: 1,
        lastComputedAt: null,
      });
    },
  };
});

function describeError(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === 'string') return error;
  return 'Неизвестная ошибка';
}

/** Параметры активной реализации. */
export function useActiveParameters(): ModelParameters {
  const id = useAppStore((state) => state.activeImplementationId);
  const record = useAppStore((state) => state.implementations[id]);
  return record?.parameters ?? DEFAULT_PARAMETERS;
}

/** Результат активной реализации (или null). */
export function useActiveResult(): SimulationResult | null {
  const id = useAppStore((state) => state.activeImplementationId);
  return useAppStore((state) => state.results[id] ?? null);
}
