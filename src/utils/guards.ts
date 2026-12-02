/**
 * Валидация данных, загружаемых извне (резервная копия JSON), и type guards
 * для безопасной работы с `unknown`.
 *
 * Зачем это нужно: файл резервной копии — это `JSON.parse`, то есть произвольные данные.
 * TypeScript-тип `BackupDocument` после `JSON.parse` ничего не гарантирует, поэтому перед
 * записью в IndexedDB структура проверяется, а пользователю выдаётся понятное сообщение
 * на русском (а не `TypeError` где-то в недрах хранилища).
 *
 * Все проверки не бросают ошибок в `is*`-функциях (они возвращают boolean) и бросают
 * `Error` с русским текстом в `assert*`/`parse*`-функциях.
 */

import type {
  BackupDocument,
  ControlPoint,
  DisturbanceConfig,
  ImplementationId,
  ImplementationRecord,
  ModelParameters,
  RunRecord,
  SimulationDiagnostics,
  SimulationMeta,
  SimulationResult,
} from '@/types';
import { DISTURBANCE_IDS, IMPLEMENTATION_IDS, VARIABLE_IDS } from '@/types';
import type {
  AuxiliaryMode,
  DisturbanceId,
  DisturbanceShape,
  SolverMethod,
  SolverSettings,
  VariableId,
} from '@/types';
import {
  AUXILIARY_MODE_OPTIONS,
  DISTURBANCE_SHAPES,
  SOLVER_METHODS,
} from '@/constants/modelMetadata';
import { isFiniteNumber } from './format';

/** Формат файла резервной копии (совпадает с BackupDocument['format']). */
export const BACKUP_FORMAT = 'storage-efficiency-model-backup' as const;

/** Версия формата резервной копии, поддерживаемая приложением. */
export const BACKUP_VERSION = 1;

const AUXILIARY_MODES: readonly AuxiliaryMode[] = AUXILIARY_MODE_OPTIONS.map((option) => option.value);
const DISTURBANCE_SHAPES_VALUES: readonly DisturbanceShape[] = DISTURBANCE_SHAPES.map((spec) => spec.shape);
const SOLVER_METHODS_VALUES: readonly SolverMethod[] = SOLVER_METHODS.map((method) => method.value);

/** Является ли значение простым объектом (не null, не массив). */
export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Сообщение об ошибке для любого перехваченного значения. */
export function describeError(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === 'string') return error;
  if (isRecord(error) && typeof error.message === 'string') return error.message;
  return 'неизвестная ошибка';
}

// ---------------------------------------------------------------------------
// Проверки отдельных значений
// ---------------------------------------------------------------------------

function fail(message: string): never {
  throw new Error(message);
}

function requireRecord(value: unknown, path: string): Record<string, unknown> {
  if (!isRecord(value)) fail(`Поле «${path}» должно быть объектом.`);
  return value;
}

function requireArray(value: unknown, path: string): readonly unknown[] {
  if (!Array.isArray(value)) fail(`Поле «${path}» должно быть массивом.`);
  return value;
}

function requireString(value: unknown, path: string): string {
  if (typeof value !== 'string') fail(`Поле «${path}» должно быть строкой.`);
  return value;
}

function requireFiniteNumber(value: unknown, path: string): number {
  if (!isFiniteNumber(value)) fail(`Поле «${path}» должно быть числом.`);
  return value;
}

function requireBoolean(value: unknown, path: string): boolean {
  if (typeof value !== 'boolean') fail(`Поле «${path}» должно быть логическим значением.`);
  return value;
}

function requireOneOf<T extends string>(value: unknown, allowed: readonly T[], path: string): T {
  if (typeof value !== 'string' || !allowed.includes(value as T)) {
    fail(`Поле «${path}» содержит недопустимое значение: ${String(value)}.`);
  }
  return value as T;
}

function requireImplementationId(value: unknown, path: string): ImplementationId {
  if (!isFiniteNumber(value) || !IMPLEMENTATION_IDS.includes(value as ImplementationId)) {
    fail(`Поле «${path}» должно быть идентификатором реализации (1…5).`);
  }
  return value as ImplementationId;
}

/** Проверяет, что объект содержит конечные числа для всех X1…X14. */
function assertVariableNumbers(
  value: unknown,
  path: string,
): asserts value is Readonly<Record<VariableId, number>> {
  const record = requireRecord(value, path);
  for (const id of VARIABLE_IDS) {
    requireFiniteNumber(record[id], `${path}.${id}`);
  }
}

// ---------------------------------------------------------------------------
// ModelParameters
// ---------------------------------------------------------------------------

function assertSolverSettings(value: unknown, path: string): asserts value is SolverSettings {
  const record = requireRecord(value, path);
  requireOneOf(record.method, SOLVER_METHODS_VALUES, `${path}.method`);
  requireFiniteNumber(record.rtol, `${path}.rtol`);
  requireFiniteNumber(record.atol, `${path}.atol`);
  requireFiniteNumber(record.maxStep, `${path}.maxStep`);
  requireFiniteNumber(record.tStart, `${path}.tStart`);
  requireFiniteNumber(record.tEnd, `${path}.tEnd`);
  requireFiniteNumber(record.outputPoints, `${path}.outputPoints`);
}

function assertDisturbanceConfig(value: unknown, path: string): asserts value is DisturbanceConfig {
  const record = requireRecord(value, path);
  requireOneOf(record.id, DISTURBANCE_IDS, `${path}.id`);
  requireOneOf(record.shape, DISTURBANCE_SHAPES_VALUES, `${path}.shape`);
  const params = requireRecord(record.params, `${path}.params`);
  for (const [key, paramValue] of Object.entries(params)) {
    requireFiniteNumber(paramValue, `${path}.params.${key}`);
  }
}

function assertDisturbances(value: unknown, path: string): asserts value is readonly DisturbanceConfig[] {
  const items = requireArray(value, path);
  const seen = new Set<DisturbanceId>();
  items.forEach((item, index) => {
    assertDisturbanceConfig(item, `${path}[${index}]`);
    seen.add((item as DisturbanceConfig).id);
  });
  for (const id of DISTURBANCE_IDS) {
    if (!seen.has(id)) fail(`Поле «${path}»: отсутствует конфигурация возмущения ${id}.`);
  }
}

function assertAuxiliaryCoefficients(value: unknown, path: string): void {
  const record = requireRecord(value, path);
  for (const [key, coefficients] of Object.entries(record)) {
    const items = requireArray(coefficients, `${path}.${key}`);
    items.forEach((coefficient, index) => {
      requireFiniteNumber(coefficient, `${path}.${key}[${index}]`);
    });
  }
}

function assertModelParameters(value: unknown, path: string): asserts value is ModelParameters {
  const record = requireRecord(value, path);
  assertVariableNumbers(record.initialValues, `${path}.initialValues`);
  assertVariableNumbers(record.recommendedValues, `${path}.recommendedValues`);
  assertVariableNumbers(record.maxRecommendedValues, `${path}.maxRecommendedValues`);
  assertVariableNumbers(record.minValues, `${path}.minValues`);
  assertVariableNumbers(record.maxValues, `${path}.maxValues`);
  assertVariableNumbers(record.weights, `${path}.weights`);
  requireOneOf(record.auxiliaryMode, AUXILIARY_MODES, `${path}.auxiliaryMode`);
  assertAuxiliaryCoefficients(record.auxiliaryCoefficients, `${path}.auxiliaryCoefficients`);
  assertDisturbances(record.disturbances, `${path}.disturbances`);
  assertSolverSettings(record.solver, `${path}.solver`);
  requireBoolean(record.reportRangeViolations, `${path}.reportRangeViolations`);
}

/** Являются ли данные корректной конфигурацией ModelParameters. */
export function isModelParameters(value: unknown): value is ModelParameters {
  try {
    assertModelParameters(value, 'parameters');
    return true;
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// SimulationResult
// ---------------------------------------------------------------------------

function assertNumberArray(value: unknown, path: string): readonly number[] {
  const items = requireArray(value, path);
  items.forEach((item, index) => {
    requireFiniteNumber(item, `${path}[${index}]`);
  });
  return items as readonly number[];
}

function assertSeries(
  value: unknown,
  path: string,
  ids: readonly string[],
  expectedLength: number,
): void {
  const record = requireRecord(value, path);
  for (const id of ids) {
    const series = assertNumberArray(record[id], `${path}.${id}`);
    if (series.length !== expectedLength) {
      fail(
        `Поле «${path}.${id}» содержит ${series.length} значений, ожидалось ${expectedLength} (как в массиве времени).`,
      );
    }
  }
}

function assertControlPoint(value: unknown, path: string): asserts value is ControlPoint {
  const record = requireRecord(value, path);
  requireFiniteNumber(record.index, `${path}.index`);
  requireFiniteNumber(record.t, `${path}.t`);
  assertVariableNumbers(record.values, `${path}.values`);
}

function assertDiagnostics(value: unknown, path: string): asserts value is SimulationDiagnostics {
  const record = requireRecord(value, path);
  requireString(record.method, `${path}.method`);
  for (const key of [
    'rtol',
    'atol',
    'nfev',
    'njev',
    'nlu',
    'steps',
    'elapsedMs',
    'minValue',
    'maxValue',
  ] as const) {
    requireFiniteNumber(record[key], `${path}.${key}`);
  }
  requireBoolean(record.finite, `${path}.finite`);
  const warnings = requireArray(record.warnings, `${path}.warnings`);
  warnings.forEach((warning, index) => requireString(warning, `${path}.warnings[${index}]`));
  const violations = requireArray(record.rangeViolations, `${path}.rangeViolations`);
  violations.forEach((violation, index) => {
    const item = requireRecord(violation, `${path}.rangeViolations[${index}]`);
    requireOneOf(item.variable, VARIABLE_IDS, `${path}.rangeViolations[${index}].variable`);
    requireFiniteNumber(item.t, `${path}.rangeViolations[${index}].t`);
    requireFiniteNumber(item.value, `${path}.rangeViolations[${index}].value`);
    requireOneOf(item.bound, ['min', 'max'] as const, `${path}.rangeViolations[${index}].bound`);
  });
}

function assertSimulationMeta(value: unknown, path: string): asserts value is SimulationMeta {
  const record = requireRecord(value, path);
  for (const key of ['computedAt', 'pythonVersion', 'numpyVersion', 'scipyVersion', 'modelVersion'] as const) {
    requireString(record[key], `${path}.${key}`);
  }
}

function assertSimulationResult(value: unknown, path: string): asserts value is SimulationResult {
  const record = requireRecord(value, path);
  requireOneOf(record.status, ['ok', 'error'] as const, `${path}.status`);
  requireString(record.message, `${path}.message`);
  const time = assertNumberArray(record.time, `${path}.time`);
  assertSeries(record.series, `${path}.series`, VARIABLE_IDS, time.length);
  assertSeries(record.disturbances, `${path}.disturbances`, DISTURBANCE_IDS, time.length);
  const controlPoints = requireArray(record.controlPoints, `${path}.controlPoints`);
  controlPoints.forEach((point, index) => assertControlPoint(point, `${path}.controlPoints[${index}]`));
  if (record.diagnostics !== null) assertDiagnostics(record.diagnostics, `${path}.diagnostics`);
  if (record.meta !== null) assertSimulationMeta(record.meta, `${path}.meta`);
}

/** Является ли значение корректным результатом расчёта. */
export function isSimulationResult(value: unknown): value is SimulationResult {
  try {
    assertSimulationResult(value, 'result');
    return true;
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// Записи хранилища и резервная копия
// ---------------------------------------------------------------------------

function assertImplementationRecord(value: unknown, path: string): asserts value is ImplementationRecord {
  const record = requireRecord(value, path);
  requireImplementationId(record.id, `${path}.id`);
  requireString(record.name, `${path}.name`);
  assertModelParameters(record.parameters, `${path}.parameters`);
  requireString(record.updatedAt, `${path}.updatedAt`);
  if (record.lastRunId !== null && typeof record.lastRunId !== 'string') {
    fail(`Поле «${path}.lastRunId» должно быть строкой или null.`);
  }
}

/** Является ли значение корректной записью реализации модели. */
export function isImplementationRecord(value: unknown): value is ImplementationRecord {
  try {
    assertImplementationRecord(value, 'implementation');
    return true;
  } catch {
    return false;
  }
}

function assertRunRecord(value: unknown, path: string): asserts value is RunRecord {
  const record = requireRecord(value, path);
  requireString(record.runId, `${path}.runId`);
  requireImplementationId(record.implementationId, `${path}.implementationId`);
  requireString(record.savedAt, `${path}.savedAt`);
  assertModelParameters(record.parameters, `${path}.parameters`);
  assertSimulationResult(record.result, `${path}.result`);
}

/** Является ли значение корректной записью сохранённого расчёта. */
export function isRunRecord(value: unknown): value is RunRecord {
  try {
    assertRunRecord(value, 'run');
    return true;
  } catch {
    return false;
  }
}

/**
 * Приводит произвольные данные к BackupDocument, проверяя формат и структуру.
 * Бросает Error с понятным русским сообщением, если файл не является резервной копией
 * или повреждён.
 */
export function parseBackupDocument(raw: unknown): BackupDocument {
  const record = requireRecord(raw, 'корневой объект');
  if (record.format !== BACKUP_FORMAT) {
    fail(
      'Файл не является резервной копией приложения: неверный маркер формата. ' +
        'Ожидался файл, созданный командой «Экспорт данных».',
    );
  }
  if (!isFiniteNumber(record.version) || !Number.isInteger(record.version) || record.version < 1) {
    fail('Файл резервной копии повреждён: некорректная версия формата.');
  }
  if (typeof record.exportedAt !== 'string') {
    fail('Файл резервной копии повреждён: отсутствует дата создания (exportedAt).');
  }

  const implementations = requireArray(record.implementations, 'implementations');
  const seenImplementationIds = new Set<ImplementationId>();
  implementations.forEach((item, index) => {
    assertImplementationRecord(item, `implementations[${index}]`);
    seenImplementationIds.add((item as ImplementationRecord).id);
  });

  const runs = requireArray(record.runs, 'runs');
  runs.forEach((item, index) => {
    assertRunRecord(item, `runs[${index}]`);
    const run = item as RunRecord;
    if (!seenImplementationIds.has(run.implementationId)) {
      fail(
        `Файл резервной копии повреждён: расчёт «${run.runId}» ссылается на отсутствующую реализацию ${run.implementationId}.`,
      );
    }
  });

  const settings = requireRecord(record.settings, 'settings');
  for (const [key, settingValue] of Object.entries(settings)) {
    requireString(settingValue, `settings.${key}`);
  }

  return raw as BackupDocument;
}

/** Разбирает текст JSON и проверяет, что это корректная резервная копия. */
export function parseBackupJson(text: string): BackupDocument {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text) as unknown;
  } catch (error) {
    fail(`Не удалось разобрать файл как JSON: ${describeError(error)}`);
  }
  return parseBackupDocument(parsed);
}

/** Является ли значение корректной резервной копией приложения. */
export function isBackupDocument(value: unknown): value is BackupDocument {
  try {
    parseBackupDocument(value);
    return true;
  } catch {
    return false;
  }
}
