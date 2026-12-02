/**
 * Базовые типы предметной области: 14 характеристик эффективности ПО хранилища данных
 * и 5 внешних возмущений.
 *
 * Источник соответствий и обозначений: docs/model_reference.md, §1 и §5
 * (документ «Моделирование характеристик хранилищ данных.docx», абзацы P004–P017, P025–P030).
 */

/** Идентификаторы переменных состояния X1…X14 (фиксированный порядок вычислительного вектора). */
export const VARIABLE_IDS = [
  'X1',
  'X2',
  'X3',
  'X4',
  'X5',
  'X6',
  'X7',
  'X8',
  'X9',
  'X10',
  'X11',
  'X12',
  'X13',
  'X14',
] as const;

export type VariableId = (typeof VARIABLE_IDS)[number];

/** Логические группы для графиков и таблиц. */
export type VariableGroup = 'integral' | 'quality' | 'support' | 'process' | 'data' | 'people';

export interface VariableMeta {
  readonly id: VariableId;
  /** Номер характеристики: X{i} → index = i. */
  readonly index: number;
  /** Полное название по документу. */
  readonly name: string;
  /** Короткая подпись для легенды графика. */
  readonly shortName: string;
  readonly group: VariableGroup;
  /** Абзац документа-источника, где перечислена характеристика. */
  readonly source: string;
}

export const VARIABLE_GROUP_TITLES: Readonly<Record<VariableGroup, string>> = {
  integral: 'Интегральные показатели',
  quality: 'Атрибуты качества ПО',
  support: 'Поддержка и функциональность',
  process: 'Процессы проектирования и тестирования',
  data: 'Данные и транзакции',
  people: 'Персонал',
};

/** Идентификаторы возмущений ζ1…ζ5. */
export const DISTURBANCE_IDS = ['zeta1', 'zeta2', 'zeta3', 'zeta4', 'zeta5'] as const;

export type DisturbanceId = (typeof DISTURBANCE_IDS)[number];

export interface DisturbanceMeta {
  readonly id: DisturbanceId;
  /** Номер ζ{i} → index = i. */
  readonly index: number;
  /** Обозначение в документе. */
  readonly symbol: string;
  readonly name: string;
  readonly description: string;
  readonly source: string;
}

/** Метка происхождения значения параметра. */
export type ParameterSource = 'document' | 'assumed';

/**
 * Описание одной вспомогательной функции f_k(·) из правых частей уравнений.
 *
 * В документе задан только факт «f_k — функция от переменной X_j» и класс функций
 * («полином невысокой степени»); сами выражения отсутствуют (docs/model_reference.md, M1).
 */
export interface AuxiliaryFunctionSpec {
  /** Идентификатор функции, например "f1". */
  readonly id: string;
  /** Уравнение (переменная состояния), в правую часть которого входит функция. */
  readonly equation: VariableId;
  /** Переменная-аргумент функции. */
  readonly argument: VariableId;
  /** Где именно стоит функция: в основном произведении или в «возмущённой» части. */
  readonly role: 'product' | 'disturbance';
  /** Ссылка на источник: "E4 / image7.wmf". */
  readonly source: string;
}

/** Вспомогательная функция, значение которой документ приравнивает к единице. */
export interface UnitFunctionSpec {
  readonly id: string;
  readonly equation: VariableId;
  readonly argument: VariableId;
  readonly source: string;
}
