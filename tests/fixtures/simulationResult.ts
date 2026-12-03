import type { SimulationResult, VariableId } from '@/types';
import { DISTURBANCE_IDS, VARIABLE_IDS } from '@/types';

/** Синтетический результат расчёта для компонентных тестов (не используется в приложении). */
export function createSimulationResult(scenario: (t: number, index: number) => number = (t) => 0.5 + t): SimulationResult {
  const time = [0, 0.25, 0.5, 0.75, 1];
  const series = {} as Record<VariableId, number[]>;
  for (const id of VARIABLE_IDS) {
    series[id] = time.map((t, index) => scenario(t, index));
  }
  const controlPoints = time.map((t, index) => ({
    index,
    t,
    values: Object.fromEntries(VARIABLE_IDS.map((id) => [id, scenario(t, index)])) as Record<VariableId, number>,
  }));
  const disturbances = Object.fromEntries(
    DISTURBANCE_IDS.map((id) => [id, time.map(() => 0.5)]),
  ) as unknown as SimulationResult['disturbances'];

  return {
    status: 'ok',
    message: 'Тестовый результат',
    time,
    series,
    disturbances,
    controlPoints,
    diagnostics: {
      method: 'RK45',
      rtol: 1e-6,
      atol: 1e-9,
      nfev: 120,
      njev: 0,
      nlu: 0,
      steps: 30,
      elapsedMs: 42,
      finite: true,
      minValue: 0.5,
      maxValue: 1.5,
      warnings: [],
      rangeViolations: [],
    },
    meta: {
      computedAt: '2026-01-01T00:00:00.000Z',
      pythonVersion: '3.12.7',
      numpyVersion: '2.0.2',
      scipyVersion: '1.14.1',
      modelVersion: '1.0.0',
    },
  };
}
