import type { SimulationRequest, SimulationResult, ComputeStatus } from './simulation';
import type { VariableId } from './model';

/** Описание модели, которое сообщает Python-ядро (единственный источник структуры уравнений). */
export interface ModelFactorInfo {
  readonly function: string;
  readonly argument: VariableId;
  readonly role: 'product' | 'disturbance';
}

export interface ModelEquationInfo {
  readonly variable: VariableId;
  /** Номер уравнения в документе-источнике, например "(2.9)". */
  readonly documentLabel: string;
  /** Ссылка на объект документа, например "image2.wmf / oleObject1.bin". */
  readonly source: string;
  /** Буквальная запись правой части. */
  readonly latex: string;
  readonly factors: readonly ModelFactorInfo[];
  readonly unitFunctions: readonly string[];
  /** Комбинация возмущений Φi(ζ). */
  readonly disturbanceExpression: string;
}

export interface MissingDataItem {
  readonly id: string;
  readonly title: string;
  readonly detail: string;
}

export interface ModelInfo {
  readonly modelVersion: string;
  readonly variables: readonly { readonly id: VariableId; readonly name: string }[];
  readonly equations: readonly ModelEquationInfo[];
  readonly auxiliaryFunctionCount: number;
  /** Описание отсутствующих в источнике данных (docs/model_reference.md, §10). */
  readonly missingData: readonly MissingDataItem[];
}

/** Сообщения от React к Web Worker. */
export type WorkerInbound =
  | { readonly type: 'init' }
  | { readonly type: 'describe' }
  | { readonly type: 'run'; readonly request: SimulationRequest }
  | { readonly type: 'cancel' }
  | { readonly type: 'dispose' };

/** Сообщения от Web Worker к React. */
export type WorkerOutbound =
  | { readonly type: 'status'; readonly status: ComputeStatus }
  | { readonly type: 'model'; readonly info: ModelInfo }
  | { readonly type: 'result'; readonly requestId: string; readonly result: SimulationResult }
  | {
      readonly type: 'error';
      readonly requestId: string | null;
      readonly message: string;
      readonly details: string | null;
    };
