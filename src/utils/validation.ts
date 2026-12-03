import type { ModelParameters } from '@/types';
import { VARIABLES } from '@/constants/modelMetadata';

/**
 * Клиентская валидация параметров модели — те же правила, что и в Python
 * (python/model/parameters.py), чтобы пользователь видел ошибки до запуска расчёта.
 * Возвращает объект «поле → сообщение».
 */
export type ValidationErrors = Record<string, string>;

export function validateModelParameters(parameters: ModelParameters): ValidationErrors {
  const errors: ValidationErrors = {};
  const { solver } = parameters;

  if (!Number.isFinite(solver.tStart)) errors['solver.tStart'] = 'Начало интервала должно быть числом.';
  if (!Number.isFinite(solver.tEnd)) errors['solver.tEnd'] = 'Конец интервала должен быть числом.';
  if (solver.tEnd <= solver.tStart) {
    errors['solver.tEnd'] = 'Конец интервала должен быть больше начала.';
  }
  if (!Number.isFinite(solver.outputPoints) || solver.outputPoints < 5) {
    errors['solver.outputPoints'] = 'Точек вывода должно быть не меньше 5 (нужно 5 контрольных точек).';
  }
  if (!Number.isFinite(solver.outputPoints) || !Number.isInteger(solver.outputPoints)) {
    errors['solver.outputPoints'] = 'Число точек вывода должно быть целым.';
  }
  if (!(solver.rtol > 0)) errors['solver.rtol'] = 'rtol должен быть положительным числом.';
  if (!(solver.atol > 0)) errors['solver.atol'] = 'atol должен быть положительным числом.';
  if (solver.maxStep < 0) errors['solver.maxStep'] = 'Максимальный шаг не может быть отрицательным.';

  for (const { id } of VARIABLES) {
    const initial = parameters.initialValues[id];
    if (!Number.isFinite(initial)) errors[`initialValues.${id}`] = 'Значение должно быть числом.';

    const recommended = parameters.recommendedValues[id];
    if (!(recommended > 0)) {
      errors[`recommendedValues.${id}`] = 'Рекомендованное значение должно быть положительным.';
    }

    const maxRecommended = parameters.maxRecommendedValues[id];
    if (!(maxRecommended > 0)) {
      errors[`maxRecommendedValues.${id}`] = 'max ' + id + '* — знаменатель нормировочного множителя, должен быть > 0.';
    }

    const low = parameters.minValues[id];
    const high = parameters.maxValues[id];
    if (Number.isFinite(low) && Number.isFinite(high) && low > high) {
      errors[`minValues.${id}`] = 'Минимум больше максимума.';
    }
  }

  if (parameters.auxiliaryMode === 'polynomial') {
    for (const [key, coefficients] of Object.entries(parameters.auxiliaryCoefficients)) {
      if (coefficients.length !== 4 || coefficients.some((value) => !Number.isFinite(value))) {
        errors[`auxiliaryCoefficients.${key}`] = 'Коэффициенты должны быть четырьмя конечными числами.';
      }
    }
  }

  for (const disturbance of parameters.disturbances) {
    for (const [key, value] of Object.entries(disturbance.params)) {
      if (!Number.isFinite(value)) {
        errors[`disturbances.${disturbance.id}.${key}`] = 'Параметр должен быть числом.';
      }
    }
  }

  return errors;
}

export function hasValidationErrors(errors: ValidationErrors): boolean {
  return Object.keys(errors).length > 0;
}
