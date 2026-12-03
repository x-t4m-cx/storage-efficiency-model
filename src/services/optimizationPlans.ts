import type { ModelParameters, SimulationResult, VariableId } from '@/types';
import { VARIABLES } from '@/constants/modelMetadata';
import { loadJson, saveJson } from '@/utils/localStore';

/**
 * Модуль оптимизации.
 *
 * ВАЖНО (математическая достоверность): в документе-источнике присутствуют только
 * ОБОЗНАЧЕНИЯ целевой функции Z(p(t)) и множества планов мероприятий P — ни выражение
 * Z, ни перечень/параметризация мероприятий не приведены (docs/model_reference.md,
 * §10, M9–M10). Поэтому:
 *
 *  - оригинальная целевая функция НЕ реализуется (нельзя выдавать произвольную формулу
 *    за авторскую);
 *  - ниже объявлен интерфейс `ObjectiveFunction` и реестр, чтобы подключить
 *    восстановленную Z(p) без переделки интерфейса;
 *  - для диагностики состояния доступен ЯВНО ПОМЕЧЕННЫЙ экспериментальный индикатор
 *    отклонения текущих значений от целевых. Он не является целевой функцией работы.
 */

export interface ObjectiveFunction {
  readonly id: string;
  readonly title: string;
  /** Является ли функция оригинальной (из научной работы) или экспериментальной. */
  readonly origin: 'document' | 'experimental';
  readonly description: string;
  /** Значение целевой функции по результату моделирования. */
  evaluate(input: ObjectiveInput): number;
}

export interface ObjectiveInput {
  readonly result: SimulationResult;
  readonly targets: Readonly<Record<VariableId, number>>;
  readonly weights: Readonly<Record<VariableId, number>>;
}

/** Экспериментальный индикатор: взвешенная сумма квадратов относительных отклонений. */
export const experimentalDeviationObjective: ObjectiveFunction = {
  id: 'experimental-deviation',
  title: 'Экспериментальный индикатор отклонения',
  origin: 'experimental',
  description:
    'S = Σ γi·((Xi_конечное − Xi*)/Xi*)². НЕ является целевой функцией Z(p(t)) из научной работы: ' +
    'её выражение в источнике отсутствует. Служит только для диагностики текущего состояния.',
  evaluate({ result, targets, weights }: ObjectiveInput): number {
    const lastPoint = result.controlPoints[result.controlPoints.length - 1];
    if (!lastPoint) return Number.NaN;
    let total = 0;
    for (const variable of VARIABLES) {
      const target = targets[variable.id];
      if (!Number.isFinite(target) || target === 0) continue;
      const actual = lastPoint.values[variable.id];
      if (!Number.isFinite(actual)) continue;
      const relative = (actual - target) / target;
      total += (weights[variable.id] ?? 1) * relative * relative;
    }
    return total;
  },
};

/** Реестр целевых функций. Оригинальная Z(p) добавляется сюда после восстановления. */
export const OBJECTIVE_FUNCTIONS: readonly ObjectiveFunction[] = [experimentalDeviationObjective];

/** Доступна ли оригинальная целевая функция научной работы. */
export function hasDocumentObjective(): boolean {
  return OBJECTIVE_FUNCTIONS.some((objective) => objective.origin === 'document');
}

export interface MeasureItem {
  readonly id: string;
  readonly title: string;
  readonly description: string;
}

export interface OptimizationPlan {
  readonly id: string;
  readonly name: string;
  readonly measures: readonly MeasureItem[];
  readonly createdAt: string;
}

const PLANS_KEY = 'storage-efficiency-model:optimization-plans:v1';

export function loadPlans(): OptimizationPlan[] {
  return loadJson<OptimizationPlan[]>(PLANS_KEY, []);
}

export function savePlans(plans: readonly OptimizationPlan[]): void {
  saveJson(PLANS_KEY, plans);
}

export function createPlan(name: string, measures: readonly MeasureItem[] = []): OptimizationPlan {
  return {
    id: `plan-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    name,
    measures,
    createdAt: new Date().toISOString(),
  };
}

/** Целевые значения по умолчанию — рекомендованные значения модели. */
export function targetsFromParameters(parameters: ModelParameters): Record<VariableId, number> {
  return { ...parameters.recommendedValues };
}
