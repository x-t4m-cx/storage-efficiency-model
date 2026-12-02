import type { ModelParameters } from './parameters';
import type { ImplementationId, SimulationResult } from './simulation';

/**
 * Сохранённая реализация модели (одна из пяти независимых).
 * Параметры каждой реализации независимы: изменение одной не влияет на остальные.
 */
export interface ImplementationRecord {
  readonly id: ImplementationId;
  readonly name: string;
  readonly parameters: ModelParameters;
  readonly updatedAt: string;
  /** Идентификатор последнего сохранённого результата (в хранилище runs), либо null. */
  readonly lastRunId: string | null;
}

/** Сохранённый результат расчёта. */
export interface RunRecord {
  readonly runId: string;
  readonly implementationId: ImplementationId;
  readonly savedAt: string;
  readonly result: SimulationResult;
  readonly parameters: ModelParameters;
}

/** Общая схема резервной копии (экспорт/импорт всех данных приложения). */
export interface BackupDocument {
  readonly format: 'storage-efficiency-model-backup';
  readonly version: number;
  readonly exportedAt: string;
  readonly implementations: readonly ImplementationRecord[];
  readonly runs: readonly RunRecord[];
  readonly settings: Readonly<Record<string, string>>;
}

/** Настройки интерфейса (LocalStorage, небольшие значения). */
export interface UiSettings {
  /** Последний открытый раздел. */
  readonly lastRoute: string;
  /** Выбранные для графика переменные. */
  readonly chartVariables: readonly string[];
  /** Показывать ли блок «О математической модели». */
  readonly showModelNotice: boolean;
  /** Идентификатор активной реализации. */
  readonly activeImplementation: ImplementationId;
}
