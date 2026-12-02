import type {
  BackupDocument,
  ComputeStatus,
  ImplementationId,
  ImplementationRecord,
  ModelInfo,
  ModelParameters,
  RunRecord,
  SimulationRequest,
  SimulationResult,
  UiSettings,
} from '@/types';

/**
 * Контракты сервисов. Реализации находится в одноимённых модулях:
 *  - `storageService.ts`   → `export const storageService: StorageService`
 *  - `computeService.ts`   → `export const computeService: ComputeService`
 *  - `exportService.ts`    → `export const exportService: ExportService`
 *
 * Контракты намеренно отделены от реализаций, чтобы интерфейс не зависел от деталей
 * IndexedDB / Pyodide / Web Worker.
 */

/** Хранилище данных в браузере (IndexedDB). */
export interface StorageService {
  init(): Promise<void>;
  listImplementations(): Promise<ImplementationRecord[]>;
  getImplementation(id: ImplementationId): Promise<ImplementationRecord>;
  saveImplementation(record: ImplementationRecord): Promise<void>;
  /** Сброс реализации к значениям по умолчанию. */
  resetImplementation(id: ImplementationId): Promise<ImplementationRecord>;
  listRuns(implementationId?: ImplementationId): Promise<RunRecord[]>;
  getRun(runId: string): Promise<RunRecord | null>;
  saveRun(run: RunRecord): Promise<void>;
  deleteRun(runId: string): Promise<void>;
  clearAll(): Promise<void>;
  exportBackup(): Promise<BackupDocument>;
  importBackup(document: BackupDocument): Promise<void>;
}

/** Вычислительное ядро (Pyodide в Web Worker). */
export interface ComputeService {
  /** Идемпотентная инициализация; повторный вызов не перезагружает ядро. */
  start(): Promise<void>;
  /** Описание модели, полученное из Python (единственный источник структуры уравнений). */
  describe(): Promise<ModelInfo>;
  simulate(request: SimulationRequest): Promise<SimulationResult>;
  /** Отмена текущего расчёта, если он ещё выполняется. */
  cancel(): void;
  getStatus(): ComputeStatus;
  subscribe(listener: (status: ComputeStatus) => void): () => void;
  dispose(): void;
}

export interface ExportInput {
  readonly result: SimulationResult;
  readonly parameters: ModelParameters;
  readonly implementationName: string;
  readonly modelInfo: ModelInfo | null;
  /** Опциональные PNG-графики (data URI) для HTML-отчёта. */
  readonly chartImages?: readonly { readonly title: string; readonly dataUrl: string }[];
}

/** Экспорт результатов; всё выполняется в браузере. */
export interface ExportService {
  /** CSV с числовыми результатами (время, X1…X14, ζ1…ζ5). */
  buildCsv(input: ExportInput): Blob;
  /** JSON с полной конфигурацией и результатами эксперимента. */
  buildJson(input: ExportInput): Blob;
  /** Автономный HTML-отчёт. */
  buildHtmlReport(input: ExportInput): Blob;
  /** Скачивание Blob в браузере. */
  download(blob: Blob, fileName: string): void;
  /** Имя файла с отметкой времени. */
  buildFileName(base: string, extension: string, date?: Date): string;
}

/** Настройки интерфейса (LocalStorage). */
export interface SettingsService {
  load(): UiSettings;
  save(settings: UiSettings): void;
  reset(): UiSettings;
}
