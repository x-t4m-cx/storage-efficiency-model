import { describe, expect, it } from 'vitest';
import { validateModelParameters } from '@/utils/validation';
import { createDefaultParameters, VARIABLES, DISTURBANCES } from '@/constants/modelMetadata';
import { VARIABLE_IDS, DISTURBANCE_IDS } from '@/types';

/** Неизменяемые параметры копируются в изменяемый объект для проверки ошибочных входов. */
function invalid(overrides: {
  solver?: Record<string, number | string>;
  maxRecommendedValues?: Record<string, number>;
  minValues?: Record<string, number>;
  maxValues?: Record<string, number>;
}): ReturnType<typeof createDefaultParameters> {
  const base = createDefaultParameters();
  return {
    ...base,
    solver: { ...base.solver, ...(overrides.solver ?? {}) } as typeof base.solver,
    maxRecommendedValues: { ...base.maxRecommendedValues, ...(overrides.maxRecommendedValues ?? {}) },
    minValues: { ...base.minValues, ...(overrides.minValues ?? {}) },
    maxValues: { ...base.maxValues, ...(overrides.maxValues ?? {}) },
  };
}

describe('валидация параметров модели', () => {
  it('параметры по умолчанию корректны', () => {
    expect(validateModelParameters(createDefaultParameters())).toEqual({});
  });

  it('требует t1 > t0', () => {
    expect(validateModelParameters(invalid({ solver: { tEnd: 0 } }))['solver.tEnd']).toBeTruthy();
  });

  it('требует не менее 5 точек вывода', () => {
    expect(validateModelParameters(invalid({ solver: { outputPoints: 4 } }))['solver.outputPoints']).toBeTruthy();
  });

  it('требует положительный нормировочный множитель', () => {
    expect(
      validateModelParameters(invalid({ maxRecommendedValues: { X7: 0 } }))['maxRecommendedValues.X7'],
    ).toBeTruthy();
  });

  it('требует положительное rtol', () => {
    expect(validateModelParameters(invalid({ solver: { rtol: 0 } }))['solver.rtol']).toBeTruthy();
  });

  it('проверяет согласованность min/max', () => {
    expect(
      validateModelParameters(invalid({ minValues: { X2: 0.9 }, maxValues: { X2: 0.1 } }))['minValues.X2'],
    ).toBeTruthy();
  });
});

describe('метаданные модели', () => {
  it('содержит ровно 14 характеристик в порядке X1…X14', () => {
    expect(VARIABLES.map((variable) => variable.id)).toEqual([...VARIABLE_IDS]);
    expect(VARIABLES).toHaveLength(14);
  });

  it('содержит ровно 5 возмущений', () => {
    expect(DISTURBANCES.map((item) => item.id)).toEqual([...DISTURBANCE_IDS]);
    expect(DISTURBANCES).toHaveLength(5);
  });

  it('все характеристики имеют уникальные имена и индексы 1…14', () => {
    const names = new Set(VARIABLES.map((variable) => variable.name));
    expect(names.size).toBe(14);
    expect(VARIABLES.map((variable) => variable.index)).toEqual(
      Array.from({ length: 14 }, (_, index) => index + 1),
    );
  });

  it('параметры по умолчанию содержат значения для всех переменных', () => {
    const parameters = createDefaultParameters();
    for (const id of VARIABLE_IDS) {
      expect(Number.isFinite(parameters.initialValues[id])).toBe(true);
      expect(Number.isFinite(parameters.recommendedValues[id])).toBe(true);
      expect(parameters.maxRecommendedValues[id]).toBeGreaterThan(0);
      expect(Number.isFinite(parameters.weights[id])).toBe(true);
    }
    expect(parameters.disturbances).toHaveLength(5);
  });

  it('при генерации по умолчанию все пять возмущений имеют форму и параметры', () => {
    const parameters = createDefaultParameters();
    for (const disturbance of parameters.disturbances) {
      expect(disturbance.shape).toBeTruthy();
      expect(Object.keys(disturbance.params).length).toBeGreaterThan(0);
    }
  });
});
