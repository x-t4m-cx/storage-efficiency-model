import type {
  DisturbanceId,
  DisturbanceMeta,
  VariableGroup,
  VariableId,
  VariableMeta,
} from '../types/model';
import type {
  DisturbanceShape,
  DisturbanceShapeSpec,
  ModelParameters,
  SolverSettings,
} from '../types/parameters';
import { DISTURBANCE_IDS, VARIABLE_IDS } from '../types/model';
export { VARIABLE_GROUP_TITLES } from '../types/model';

/**
 * Презентационные метаданные модели: названия характеристик и возмущений.
 * Структура уравнений здесь НЕ дублируется — её единственный источник — Python-ядро
 * (python/model/equations.py), интерфейс получает её сообщением 'describe'.
 *
 * Соответствие X1…X14 взято из задания и подтверждено документом (docs/model_reference.md, §1).
 */

const VARIABLE_ROWS: readonly [VariableId, string, string, VariableGroup, string][] = [
  ['X1', 'Эффективность функционирования хранилища данных', 'Эффективность хранилища', 'integral', 'P004'],
  ['X2', 'Качество программного обеспечения', 'Качество ПО', 'integral', 'P005'],
  ['X3', 'Корректность ПО', 'Корректность', 'quality', 'P006'],
  ['X4', 'Надёжность ПО', 'Надёжность', 'quality', 'P007'],
  ['X5', 'Доступность ПО', 'Доступность', 'quality', 'P008'],
  ['X6', 'Возможность интенсивного использования ПО', 'Интенсивное использование', 'quality', 'P009'],
  ['X7', 'Прослеживаемость ПО', 'Прослеживаемость', 'support', 'P010'],
  ['X8', 'Функциональная полнота ПО', 'Функциональная полнота', 'support', 'P011'],
  ['X9', 'Обеспечение требуемой последовательности работ при проектировании хранилища', 'Последовательность работ', 'process', 'P012'],
  ['X10', 'Практичность ПО', 'Практичность', 'support', 'P013'],
  ['X11', 'Устойчивость к ошибкам данных ПО', 'Устойчивость к ошибкам данных', 'data', 'P014'],
  ['X12', 'Эффективность выполнения транзакций', 'Эффективность транзакций', 'data', 'P015'],
  ['X13', 'Степень мотивации персонала, осуществляющего эксплуатацию хранилища', 'Мотивация персонала', 'people', 'P016'],
  ['X14', 'Удобство тестирования ПО', 'Удобство тестирования', 'process', 'P017'],
];

export const VARIABLES: readonly VariableMeta[] = VARIABLE_ROWS.map(
  ([id, name, shortName, group, source], position) => ({
    id,
    index: position + 1,
    name,
    shortName,
    group,
    source,
  }),
);

export const VARIABLE_BY_ID: Readonly<Record<VariableId, VariableMeta>> = Object.fromEntries(
  VARIABLES.map((variable) => [variable.id, variable]),
) as Readonly<Record<VariableId, VariableMeta>>;

export const VARIABLE_GROUPS: readonly VariableGroup[] = [
  'integral',
  'quality',
  'support',
  'process',
  'data',
  'people',
];

export function variablesOfGroup(group: VariableGroup): readonly VariableMeta[] {
  return VARIABLES.filter((variable) => variable.group === group);
}

export const DISTURBANCES: readonly DisturbanceMeta[] = [
  {
    id: 'zeta1',
    index: 1,
    symbol: 'ζ1(t)',
    name: 'Увеличение количества источников новых данных',
    description:
      'Рост числа источников новых данных, предназначенных для интеграции с данными хранилища. Увеличивает нагрузку на интеграцию и требования к качеству ПО.',
    source: 'P026',
  },
  {
    id: 'zeta2',
    index: 2,
    symbol: 'ζ2(t)',
    name: 'Частота изменения периодов сдачи финансовой отчётности',
    description:
      'Изменение периодов сдачи финансовой отчётности предприятия, требующее перестройки отчётных контуров хранилища.',
    source: 'P027',
  },
  {
    id: 'zeta3',
    index: 3,
    symbol: 'ζ3(t)',
    name: 'Сокращение квалифицированной поддержки вендора',
    description:
      'Сокращение квалифицированной поддержки вендора, вызванное ужесточением режима санкций. Снижает доступность внешней экспертизы.',
    source: 'P028',
  },
  {
    id: 'zeta4',
    index: 4,
    symbol: 'ζ4(t)',
    name: 'Рост интенсивности перехода на Open Source решения',
    description:
      'Рост интенсивности перехода на решения с открытым исходным кодом при развитии хранилища данных.',
    source: 'P029',
  },
  {
    id: 'zeta5',
    index: 5,
    symbol: 'ζ5(t)',
    name: 'Увеличение количества новых стандартов',
    description:
      'Увеличение количества новых стандартов при реализации Open Source решений, усложняющее соблюдение требований.',
    source: 'P030',
  },
];

export const DISTURBANCE_BY_ID: Readonly<Record<DisturbanceId, DisturbanceMeta>> = Object.fromEntries(
  DISTURBANCES.map((item) => [item.id, item]),
) as Readonly<Record<DisturbanceId, DisturbanceMeta>>;

/**
 * Библиотека форм функций возмущений.
 *
 * В документе функций ζi(t) нет (docs/model_reference.md, M8): задан только смысл и диапазон
 * ζi(t) ∈ [0; 1]. Поэтому все формы — явно экспериментальные, пользователь выбирает форму
 * и её параметры сам; значения по умолчанию помечены как экспериментальные.
 */
export const DISTURBANCE_SHAPES: readonly DisturbanceShapeSpec[] = [
  {
    shape: 'constant',
    label: 'Постоянная',
    formula: 'ζ(t) = c',
    params: [
      { key: 'c', label: 'c — уровень', min: 0, max: 1, step: 0.01, defaultValue: 0.5 },
    ],
  },
  {
    shape: 'linear',
    label: 'Линейная',
    formula: 'ζ(t) = c0 + k·(t − t0)',
    params: [
      { key: 'c0', label: 'c0 — значение в t0', min: 0, max: 1, step: 0.01, defaultValue: 0.2 },
      { key: 'k', label: 'k — скорость изменения', min: -1, max: 1, step: 0.01, defaultValue: 0.6 },
    ],
  },
  {
    shape: 'quadratic',
    label: 'Квадратичная',
    formula: 'ζ(t) = c0 + k·(t − t0)²',
    params: [
      { key: 'c0', label: 'c0 — значение в t0', min: 0, max: 1, step: 0.01, defaultValue: 0.2 },
      { key: 'k', label: 'k — кривизна', min: -2, max: 2, step: 0.01, defaultValue: 0.6 },
    ],
  },
  {
    shape: 'sine',
    label: 'Синусоидальная',
    formula: 'ζ(t) = c0 + a·sin(ω·(t − t0) + φ)',
    params: [
      { key: 'c0', label: 'c0 — средний уровень', min: 0, max: 1, step: 0.01, defaultValue: 0.5 },
      { key: 'a', label: 'a — амплитуда', min: 0, max: 1, step: 0.01, defaultValue: 0.3 },
      { key: 'omega', label: 'ω — частота', min: 0, max: 50, step: 0.1, defaultValue: 6.283 },
      { key: 'phi', label: 'φ — сдвиг фазы', min: -6.29, max: 6.29, step: 0.01, defaultValue: 0 },
    ],
  },
  {
    shape: 'logistic',
    label: 'Логистическая',
    formula: 'ζ(t) = c0 + a / (1 + exp(−k·(t − t0 − m)))',
    params: [
      { key: 'c0', label: 'c0 — нижний уровень', min: 0, max: 1, step: 0.01, defaultValue: 0.1 },
      { key: 'a', label: 'a — высота перехода', min: 0, max: 1, step: 0.01, defaultValue: 0.7 },
      { key: 'k', label: 'k — крутизна', min: 0, max: 100, step: 0.5, defaultValue: 12 },
      { key: 'm', label: 'm — середина перехода (t − t0)', min: -10, max: 10, step: 0.01, defaultValue: 0.5 },
    ],
  },
];

export function disturbanceShapeSpec(shape: DisturbanceShape): DisturbanceShapeSpec {
  const spec = DISTURBANCE_SHAPES.find((item) => item.shape === shape);
  if (!spec) throw new Error(`Неизвестная форма возмущения: ${shape}`);
  return spec;
}

export function defaultDisturbanceParams(shape: DisturbanceShape): Record<string, number> {
  const result: Record<string, number> = {};
  for (const param of disturbanceShapeSpec(shape).params) result[param.key] = param.defaultValue;
  return result;
}

/**
 * Значения по умолчанию для всех параметров.
 *
 * ВНИМАНИЕ: документ-источник не содержит ни одного числового значения параметров
 * (docs/model_reference.md, §7, §10: M2–M7). Поэтому всё ниже — экспериментальные значения,
 * явно помеченные в интерфейсе как не являющиеся исходными данными автора модели.
 */
export const DEFAULT_SOLVER: SolverSettings = {
  method: 'RK45',
  rtol: 1e-6,
  atol: 1e-9,
  maxStep: 0,
  tStart: 0,
  tEnd: 1,
  outputPoints: 101,
};

function uniformRecord(value: number): Record<VariableId, number> {
  return Object.fromEntries(VARIABLE_IDS.map((id) => [id, value])) as Record<VariableId, number>;
}

export function createDefaultParameters(overrides?: Partial<ModelParameters>): ModelParameters {
  const base: ModelParameters = {
    initialValues: uniformRecord(0.5),
    recommendedValues: uniformRecord(0.9),
    maxRecommendedValues: uniformRecord(1),
    minValues: uniformRecord(0),
    maxValues: uniformRecord(1),
    weights: uniformRecord(1),
    auxiliaryMode: 'unit',
    auxiliaryCoefficients: {},
    disturbances: DISTURBANCE_IDS.map((id) => ({
      id,
      shape: 'constant' as DisturbanceShape,
      params: defaultDisturbanceParams('constant'),
    })),
    solver: { ...DEFAULT_SOLVER },
    reportRangeViolations: true,
  };
  return overrides ? { ...base, ...overrides } : base;
}

export const DEFAULT_PARAMETERS: ModelParameters = createDefaultParameters();

export const SOLVER_METHODS: readonly { value: SolverSettings['method']; label: string }[] = [
  { value: 'RK45', label: 'RK45 — Рунге—Кутта 4(5), по умолчанию' },
  { value: 'RK23', label: 'RK23 — Рунге—Кутта 2(3)' },
  { value: 'DOP853', label: 'DOP853 — Дорманд—Принс 8(5,3)' },
  { value: 'Radau', label: 'Radau — неявный метод Радо IIA' },
  { value: 'BDF', label: 'BDF — метод обратного дифференцирования' },
  { value: 'LSODA', label: 'LSODA — автоматическое переключение' },
];

export const AUXILIARY_MODE_OPTIONS: readonly {
  value: ModelParameters['auxiliaryMode'];
  label: string;
  description: string;
}[] = [
  {
    value: 'unit',
    label: 'f_k ≡ 1 (заглушка)',
    description:
      'Все вспомогательные функции равны единице. Ничего не предполагается о их виде, модель реагирует только на возмущения. Не является моделью из научной работы.',
  },
  {
    value: 'normalized-linear',
    label: 'Нормированная линейная (экспериментальная)',
    description:
      'f_k(Xj) = Xj / Xj*. Экспериментальная гипотеза, в источнике отсутствует.',
  },
  {
    value: 'polynomial',
    label: 'Пользовательские полиномы (экспериментальная)',
    description:
      'f_k(x) = a0 + a1·x + a2·x² + a3·x³. Документ указывает лишь класс функций — «полиномы невысокой степени»; коэффициенты задаёт пользователь.',
  },
];
