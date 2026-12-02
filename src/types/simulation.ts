import type { DisturbanceId, VariableId } from './model';
import type { ModelParameters } from './parameters';

/** Идентификатор реализации модели: 1…5 (пять независимых реализаций). */
export type ImplementationId = 1 | 2 | 3 | 4 | 5;

export const IMPLEMENTATION_IDS: readonly ImplementationId[] = [1, 2, 3, 4, 5];

/** Одна контрольная точка tk = t0 + k/4·(t1 − t0), k = 0…4. */
export interface ControlPoint {
  readonly index: number;
  readonly t: number;
  readonly values: Readonly<Record<VariableId, number>>;
}

export interface SimulationDiagnostics {
  readonly method: string;
  readonly rtol: number;
  readonly atol: number;
  /** Количество вычислений правой части. */
  readonly nfev: number;
  readonly njev: number;
  readonly nlu: number;
  readonly steps: number;
  readonly elapsedMs: number;
  readonly finite: boolean;
  /** Минимум и максимум по всем переменным и всем моментам времени. */
  readonly minValue: number;
  readonly maxValue: number;
  readonly warnings: readonly string[];
  /** Переменные, вышедшие за [Xi min; Xi max]; пусто, если нарушений нет. */
  readonly rangeViolations: readonly {
    readonly variable: VariableId;
    readonly t: number;
    readonly value: number;
    readonly bound: 'min' | 'max';
  }[];
}

export interface SimulationMeta {
  readonly computedAt: string;
  readonly pythonVersion: string;
  readonly numpyVersion: string;
  readonly scipyVersion: string;
  readonly modelVersion: string;
}

export type SimulationStatus = 'ok' | 'error';

export interface SimulationResult {
  readonly status: SimulationStatus;
  /** Понятное пользователю сообщение (при status='error' — причина). */
  readonly message: string;
  /** Равномерная сетка времени, длина N. */
  readonly time: readonly number[];
  /** Значения X1…X14, длина N. */
  readonly series: Readonly<Record<VariableId, readonly number[]>>;
  /** Значения ζ1…ζ5 в тех же моментах времени, что используются при интегрировании. */
  readonly disturbances: Readonly<Record<DisturbanceId, readonly number[]>>;
  /** Пять контрольных точек. */
  readonly controlPoints: readonly ControlPoint[];
  readonly diagnostics: SimulationDiagnostics | null;
  readonly meta: SimulationMeta | null;
}

export interface SimulationRequest {
  readonly requestId: string;
  readonly implementationId: ImplementationId;
  readonly parameters: ModelParameters;
}

/** Этапы инициализации вычислительного ядра. */
export type ComputeStage =
  | 'idle'
  | 'starting'
  | 'loading-pyodide'
  | 'loading-packages'
  | 'installing-model'
  | 'ready'
  | 'error';

export interface ComputeStatus {
  readonly stage: ComputeStage;
  readonly message: string;
  /** 0…1, если известен прогресс. */
  readonly progress: number | null;
  readonly error: string | null;
}
