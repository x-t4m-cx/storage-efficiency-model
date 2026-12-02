import type {
  DisturbanceId,
  ParameterSource,
  VariableId,
} from './model';

/**
 * Параметры математической модели.
 *
 * ВАЖНО: ни одно числовое значение коэффициентов/параметров в документе-источнике не задано
 * (docs/model_reference.md, §7 и §10). Поэтому все значения по умолчанию — экспериментальные
 * и помечены `source: 'assumed'`. Модель восстановлена структурно.
 */

/** Режим вычисления вспомогательных функций f_k. */
export type AuxiliaryMode =
  /** f_k(x) = 1 для всех k — заглушка, не вносящая дополнительных допущений о виде функции. */
  | 'unit'
  /** f_k(x) = x / X_j* — нормированная линейная зависимость (экспериментальный режим). */
  | 'normalized-linear'
  /** f_k(x) = a0 + a1·x + a2·x² + a3·x³ — коэффициенты задаёт пользователь. */
  | 'polynomial';

/** Форма функции внешнего возмущения ζ(t). */
export type DisturbanceShape =
  | 'constant'
  | 'linear'
  | 'quadratic'
  | 'sine'
  | 'logistic';

export interface DisturbanceShapeParamSpec {
  readonly key: string;
  readonly label: string;
  readonly min: number;
  readonly max: number;
  readonly step: number;
  readonly defaultValue: number;
  readonly hint?: string;
}

export interface DisturbanceShapeSpec {
  readonly shape: DisturbanceShape;
  readonly label: string;
  /** Формула в человекочитаемом виде. */
  readonly formula: string;
  readonly params: readonly DisturbanceShapeParamSpec[];
}

export interface DisturbanceConfig {
  readonly id: DisturbanceId;
  readonly shape: DisturbanceShape;
  /** Параметры формы; отсутствующий ключ означает значение по умолчанию. */
  readonly params: Readonly<Record<string, number>>;
}

/** Методы численного интегрирования, поддерживаемые SciPy (scipy.integrate.solve_ivp). */
export type SolverMethod = 'RK45' | 'RK23' | 'DOP853' | 'Radau' | 'BDF' | 'LSODA';

export interface SolverSettings {
  readonly method: SolverMethod;
  /** Относительная точность. */
  readonly rtol: number;
  /** Абсолютная точность. */
  readonly atol: number;
  /** Верхняя граница шага; 0 — автоматический выбор решателя. */
  readonly maxStep: number;
  readonly tStart: number;
  readonly tEnd: number;
  /** Количество точек равномерной сетки вывода (>= 5). */
  readonly outputPoints: number;
}

export interface ModelParameters {
  /** Начальные значения Xi(t0). */
  readonly initialValues: Readonly<Record<VariableId, number>>;
  /** Рекомендованные значения Xi* (внутренний параметр). */
  readonly recommendedValues: Readonly<Record<VariableId, number>>;
  /** max Xi* — знаменатель нормировочного множителя 1/max Xi*. */
  readonly maxRecommendedValues: Readonly<Record<VariableId, number>>;
  /** Минимально допустимые значения Xi min. */
  readonly minValues: Readonly<Record<VariableId, number>>;
  /** Максимально допустимые значения Xi max. */
  readonly maxValues: Readonly<Record<VariableId, number>>;
  /** Весовые коэффициенты γi. */
  readonly weights: Readonly<Record<VariableId, number>>;

  readonly auxiliaryMode: AuxiliaryMode;
  /** Коэффициенты [a0, a1, a2, a3] по идентификатору функции ("f1"…"f150"); только для polynomial. */
  readonly auxiliaryCoefficients: Readonly<Record<string, readonly number[]>>;

  readonly disturbances: readonly DisturbanceConfig[];
  readonly solver: SolverSettings;

  /** Проверять и сообщать о выходе значений за пределы [minValues; maxValues] (не обрезать). */
  readonly reportRangeViolations: boolean;
}

/** Метаданные параметра для интерфейса: единый источник подписей и подсказок. */
export interface ParameterFieldMeta {
  readonly key: string;
  readonly label: string;
  readonly description: string;
  readonly source: ParameterSource;
  readonly min?: number;
  readonly max?: number;
  readonly step?: number;
  readonly unit?: string;
}
