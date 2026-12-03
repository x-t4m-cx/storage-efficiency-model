import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import type { ModelParameters, VariableId } from '@/types';
import {
  AUXILIARY_MODE_OPTIONS,
  DISTURBANCES,
  DISTURBANCE_SHAPES,
  SOLVER_METHODS,
  VARIABLES,
  disturbanceShapeSpec,
} from '@/constants/modelMetadata';
import { useAppStore } from '@/store/appStore';
import { Card, CardBody, CardHeader, ErrorPanel, ModelNotice, PageHeader, StatusBadge } from '@/components/common';
import { NumberField, SelectField } from '@/components/forms';
import { validateModelParameters } from '@/utils/validation';
import { formatDateTime } from '@/utils/format';
import { IMPLEMENTATION_IDS } from '@/types/simulation';

type VariableMapField = 'initialValues' | 'recommendedValues' | 'maxRecommendedValues' | 'minValues' | 'maxValues' | 'weights';

const VARIABLE_MAP_FIELDS: readonly {
  field: VariableMapField;
  title: string;
  subtitle: string;
  assumed: boolean;
}[] = [
  { field: 'initialValues', title: 'Начальные значения Xi(t0)', subtitle: 'Задача Коши: состояние системы в начале моделирования', assumed: true },
  { field: 'recommendedValues', title: 'Рекомендованные значения Xi*', subtitle: 'Внутренний параметр модели (в документе только обозначение)', assumed: true },
  { field: 'maxRecommendedValues', title: 'max Xi* — нормировочный множитель', subtitle: 'Знаменатель множителя 1/max Xi* в правой части каждого уравнения', assumed: true },
  { field: 'weights', title: 'Весовые коэффициенты γi', subtitle: 'Используются в критериальной оценке; в документе только обозначение', assumed: true },
  { field: 'minValues', title: 'Минимальные значения Xi min', subtitle: 'Нижняя граница диапазона; значения не обрезаются, о нарушениях выдаётся отчёт', assumed: true },
  { field: 'maxValues', title: 'Максимальные значения Xi max', subtitle: 'Верхняя граница диапазона; значения не обрезаются', assumed: true },
];

const ALL_FUNCTION_IDS: readonly string[] = Array.from({ length: 150 }, (_, index) => `f${index + 1}`);

export function Parameters(): JSX.Element {
  const implementations = useAppStore((state) => state.implementations);
  const activeId = useAppStore((state) => state.activeImplementationId);
  const setActiveImplementation = useAppStore((state) => state.setActiveImplementation);
  const updateParameters = useAppStore((state) => state.updateParameters);
  const resetActiveParameters = useAppStore((state) => state.resetActiveParameters);
  const runSimulation = useAppStore((state) => state.runSimulation);
  const cancelSimulation = useAppStore((state) => state.cancelSimulation);
  const persistRun = useAppStore((state) => state.persistRun);
  const runStatus = useAppStore((state) => state.runStatus);
  const computeStatus = useAppStore((state) => state.computeStatus);
  const retryCompute = useAppStore((state) => state.retryCompute);
  const modelInfo = useAppStore((state) => state.modelInfo);

  const record = implementations[activeId];
  const parameters = record.parameters;
  const results = useAppStore((state) => state.results);
  const errors = useMemo(() => validateModelParameters(parameters), [parameters]);
  const errorsCount = Object.keys(errors).length;
  const isRunning = runStatus.state === 'running';
  const canRun = computeStatus.stage === 'ready' && errorsCount === 0 && !isRunning;

  const [bulkCoefficients, setBulkCoefficients] = useState<number[]>([0, 1, 0, 0]);

  const setField = <K extends keyof ModelParameters>(key: K, value: ModelParameters[K]): void => {
    updateParameters((current) => ({ ...current, [key]: value }));
  };

  const setVariableValue = (field: VariableMapField, id: VariableId, value: number): void => {
    updateParameters((current) => ({
      ...current,
      [field]: { ...(current[field] as Record<VariableId, number>), [id]: value },
    }));
  };

  const applyBulkCoefficients = (): void => {
    updateParameters((current) => ({
      ...current,
      auxiliaryCoefficients: Object.fromEntries(ALL_FUNCTION_IDS.map((id) => [id, [...bulkCoefficients]])),
    }));
  };

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title="Параметры модели"
        description="Каждая из пяти реализаций хранит собственный набор параметров. Изменение параметров одной реализации не влияет на остальные."
      />

      <Card>
        <CardHeader title="Реализация" subtitle="Пять независимых реализаций модели" />
        <CardBody>
          <div className="flex flex-wrap gap-2">
            {IMPLEMENTATION_IDS.map((id) => (
              <button
                key={id}
                type="button"
                className={`rounded-lg border px-3 py-2 text-sm font-medium transition-colors ${
                  id === activeId
                    ? 'border-accent bg-accent-soft text-accent'
                    : 'border-surface-border bg-surface text-ink-muted hover:bg-surface-muted'
                }`}
                data-testid={`implementation-${id}`}
                onClick={() => setActiveImplementation(id)}
              >
                {implementations[id]?.name ?? `Реализация ${id}`}
                {results[id] ? <span className="ml-1 text-ok">•</span> : null}
              </button>
            ))}
            <span className="ml-auto self-center text-xs text-ink-faint">
              сохранено: {record.lastRunId ? 'есть результат' : 'нет'} · обновлено {formatDateTime(record.updatedAt)}
            </span>
          </div>
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title="Запуск моделирования"
          subtitle="Параметры проверяются, затем выполняются в Web Worker"
          actions={
            <>
              <button type="button" className="btn-secondary" data-testid="reset-parameters" onClick={() => void resetActiveParameters()}>
                Восстановить исходные параметры
              </button>
              <button type="button" className="btn-secondary" data-testid="save-run" disabled={!results[activeId]} onClick={() => void persistRun()}>
                Сохранить результат
              </button>
              {isRunning ? (
                <button type="button" className="btn-danger" data-testid="cancel-model" onClick={cancelSimulation}>
                  Отменить расчёт
                </button>
              ) : null}
              <button
                type="button"
                className="btn-primary"
                data-testid="run-model"
                disabled={!canRun}
                onClick={() => void runSimulation()}
                title={
                  computeStatus.stage !== 'ready'
                    ? 'Вычислительное ядро ещё не готово'
                    : errorsCount > 0
                      ? 'Исправьте ошибки в параметрах'
                      : 'Запустить численное моделирование'
                }
              >
                {isRunning ? 'Выполняется…' : 'Запустить моделирование'}
              </button>
            </>
          }
        />
        <CardBody>
          <div className="flex flex-col gap-2">
            <div
              className="text-sm"
              data-testid="run-status"
              data-state={runStatus.state}
              role="status"
              aria-live="polite"
            >
              {isRunning ? (
                <StatusBadge tone="info">{runStatus.message || 'Выполняется расчёт…'}</StatusBadge>
              ) : runStatus.state === 'ok' ? (
                <StatusBadge tone="ok">{runStatus.message || 'Расчёт выполнен'}</StatusBadge>
              ) : runStatus.state === 'error' ? (
                <span className="text-danger">{runStatus.message}</span>
              ) : (
                <span className="text-ink-faint">Расчёт ещё не запускался в этом сеансе.</span>
              )}
            </div>

            {errorsCount > 0 ? (
              <div className="rounded-lg border border-danger/30 bg-danger/5 px-3 py-2 text-sm text-danger" data-testid="validation-summary">
                Найдено ошибок в параметрах: {errorsCount}. Запуск заблокирован.
              </div>
            ) : null}

            {computeStatus.stage === 'error' ? (
              <ErrorPanel
                title="Вычислительное ядро не инициализировано"
                message={computeStatus.error ?? computeStatus.message}
                onRetry={() => {
                  void retryCompute().catch(() => undefined);
                }}
              />
            ) : null}

            {computeStatus.stage !== 'ready' && computeStatus.stage !== 'error' ? (
              <p className="text-xs text-ink-faint">Ядро загружается: {computeStatus.message}</p>
            ) : null}
          </div>
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Временной интервал и численный решатель" subtitle="В документе интервал и настройки решателя отсутствуют — значения экспериментальные" />
        <CardBody>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <NumberField
              label="t0 — начало интервала"
              value={parameters.solver.tStart}
              onChange={(value) => setField('solver', { ...parameters.solver, tStart: value })}
              error={errors['solver.tStart']}
              testId="solver-tstart"
            />
            <NumberField
              label="t1 — конец интервала"
              value={parameters.solver.tEnd}
              onChange={(value) => setField('solver', { ...parameters.solver, tEnd: value })}
              error={errors['solver.tEnd']}
              testId="solver-tend"
            />
            <NumberField
              label="Точек вывода"
              value={parameters.solver.outputPoints}
              onChange={(value) => setField('solver', { ...parameters.solver, outputPoints: Math.round(value) })}
              error={errors['solver.outputPoints']}
              hint="не меньше 5"
              testId="solver-points"
            />
            <SelectField
              label="Метод интегрирования"
              value={parameters.solver.method}
              options={SOLVER_METHODS}
              onChange={(value) => setField('solver', { ...parameters.solver, method: value })}
              testId="solver-method"
            />
            <NumberField
              label="rtol — относительная точность"
              value={parameters.solver.rtol}
              onChange={(value) => setField('solver', { ...parameters.solver, rtol: value })}
              error={errors['solver.rtol']}
              testId="solver-rtol"
            />
            <NumberField
              label="atol — абсолютная точность"
              value={parameters.solver.atol}
              onChange={(value) => setField('solver', { ...parameters.solver, atol: value })}
              error={errors['solver.atol']}
              testId="solver-atol"
            />
            <NumberField
              label="maxStep (0 — автоматически)"
              value={parameters.solver.maxStep}
              onChange={(value) => setField('solver', { ...parameters.solver, maxStep: value })}
              error={errors['solver.maxStep']}
              testId="solver-maxstep"
            />
          </div>
        </CardBody>
      </Card>

      {VARIABLE_MAP_FIELDS.map((spec) => (
        <VariableMapCard
          key={spec.field}
          spec={spec}
          parameters={parameters}
          errors={errors}
          onChange={(id, value) => setVariableValue(spec.field, id, value)}
        />
      ))}

      <Card>
        <CardHeader
          title="Вспомогательные функции f1…f150"
          subtitle="В документе задан только класс функций («полиномы невысокой степени»); выражения отсутствуют"
          actions={<StatusBadge tone="warn">экспериментальный блок</StatusBadge>}
        />
        <CardBody>
          <div className="grid gap-4 lg:grid-cols-2">
            <SelectField
              label="Режим вычисления вспомогательных функций"
              value={parameters.auxiliaryMode}
              options={AUXILIARY_MODE_OPTIONS.map((option) => ({ value: option.value, label: option.label }))}
              onChange={(value) => setField('auxiliaryMode', value)}
              testId="auxiliary-mode"
            />
            <div className="text-xs text-ink-muted">
              {AUXILIARY_MODE_OPTIONS.find((option) => option.value === parameters.auxiliaryMode)?.description}
            </div>
          </div>

          {parameters.auxiliaryMode === 'polynomial' ? (
            <div className="mt-4 flex flex-col gap-3 rounded-lg border border-surface-border bg-surface-muted p-3">
              <p className="text-xs text-ink-muted">
                Коэффициенты f<sub>k</sub>(x) = a0 + a1·x + a2·x² + a3·x³. В источнике коэффициентов нет —
                задайте их сами. Значения применятся ко всем 150 функциям (индивидуальная настройка — через импорт JSON).
              </p>
              <div className="grid gap-3 sm:grid-cols-4">
                {['a0', 'a1', 'a2', 'a3'].map((label, index) => (
                  <NumberField
                    key={label}
                    label={label}
                    value={bulkCoefficients[index] ?? 0}
                    onChange={(value) =>
                      setBulkCoefficients((current) => current.map((item, position) => (position === index ? value : item)))
                    }
                    testId={`bulk-coeff-${index}`}
                  />
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button type="button" className="btn-secondary" onClick={applyBulkCoefficients}>
                  Применить ко всем функциям
                </button>
                <span className="text-xs text-ink-faint">
                  задано индивидуальных коэффициентов: {Object.keys(parameters.auxiliaryCoefficients).length} из 150
                </span>
              </div>
            </div>
          ) : null}
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Внешние возмущения ζ1…ζ5" subtitle="Функции ζi(t) в источнике отсутствуют: форма и параметры выбираются экспериментально, диапазон [0; 1] задан документом" />
        <CardBody>
          <div className="flex flex-col gap-4">
            {parameters.disturbances.map((disturbance) => {
              const meta = DISTURBANCES.find((item) => item.id === disturbance.id);
              const shapeSpec = disturbanceShapeSpec(disturbance.shape);
              return (
                <div key={disturbance.id} className="rounded-lg border border-surface-border p-3">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold text-ink">
                        {meta?.symbol} — {meta?.name}
                      </p>
                      <p className="text-xs text-ink-muted">{shapeSpec.formula}</p>
                    </div>
                    <SelectField
                      label="Форма функции"
                      value={disturbance.shape}
                      options={DISTURBANCE_SHAPES.map((shape) => ({ value: shape.shape, label: shape.label }))}
                      onChange={(shape) => {
                        const nextSpec = disturbanceShapeSpec(shape);
                        const params: Record<string, number> = {};
                        for (const param of nextSpec.params) params[param.key] = param.defaultValue;
                        updateParameters((current) => ({
                          ...current,
                          disturbances: current.disturbances.map((item) =>
                            item.id === disturbance.id ? { ...item, shape, params } : item,
                          ),
                        }));
                      }}
                      testId={`disturbance-shape-${disturbance.id}`}
                    />
                  </div>
                  <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    {shapeSpec.params.map((param) => (
                      <NumberField
                        key={param.key}
                        label={param.label}
                        value={disturbance.params[param.key] ?? param.defaultValue}
                        min={param.min}
                        max={param.max}
                        step={param.step}
                        onChange={(value) =>
                          updateParameters((current) => ({
                            ...current,
                            disturbances: current.disturbances.map((item) =>
                              item.id === disturbance.id
                                ? { ...item, params: { ...item.params, [param.key]: value } }
                                : item,
                            ),
                          }))
                        }
                        testId={`disturbance-${disturbance.id}-${param.key}`}
                      />
                    ))}
                  </div>
                  {errors[`disturbances.${disturbance.id}.c`] ? (
                    <p className="mt-2 text-xs text-danger">{errors[`disturbances.${disturbance.id}.c`]}</p>
                  ) : null}
                </div>
              );
            })}
          </div>
        </CardBody>
      </Card>

      <ModelNotice />

      {modelInfo ? (
        <Card>
          <CardHeader title="О математической модели" subtitle="Что восстановлено и чего нет в документе-источнике" />
          <CardBody>
            <div className="grid gap-4 lg:grid-cols-2">
              <div>
                <p className="text-sm font-medium text-ink">Уравнения (14)</p>
                <ul className="mt-1 max-h-64 space-y-1 overflow-auto text-xs text-ink-muted">
                  {modelInfo.equations.map((equation) => (
                    <li key={equation.variable}>
                      <span className="font-mono text-ink">{equation.variable}</span> · {equation.documentLabel} ·{' '}
                      множителей: {equation.factors.length}
                      {equation.unitFunctions.length > 0 ? ` · f=${equation.unitFunctions.join(', ')}≡1` : ''}
                    </li>
                  ))}
                </ul>
              </div>
              <div>
                <p className="text-sm font-medium text-ink">Отсутствующие данные: {modelInfo.missingData.length}</p>
                <ul className="mt-1 max-h-64 space-y-1 overflow-auto text-xs text-ink-muted">
                  {modelInfo.missingData.map((item) => (
                    <li key={item.id}>
                      <span className="font-mono text-ink">{item.id}</span> — {item.title}
                    </li>
                  ))}
                </ul>
                <Link to="/graphs" className="btn-secondary mt-3">
                  Перейти к графикам
                </Link>
              </div>
            </div>
          </CardBody>
        </Card>
      ) : null}
    </div>
  );
}

function VariableMapCard({
  spec,
  parameters,
  errors,
  onChange,
}: {
  spec: { field: VariableMapField; title: string; subtitle: string; assumed: boolean };
  parameters: ModelParameters;
  errors: Record<string, string>;
  onChange: (id: VariableId, value: number) => void;
}): JSX.Element {
  const values = parameters[spec.field] as Record<VariableId, number>;
  return (
    <Card>
      <CardHeader
        title={spec.title}
        subtitle={spec.subtitle}
        actions={spec.assumed ? <StatusBadge tone="warn">экспериментальные значения</StatusBadge> : null}
      />
      <CardBody>
        <div className="scroll-thin max-h-80 overflow-auto">
          <table className="table-base">
            <thead>
              <tr>
                <th scope="col">Обозн.</th>
                <th scope="col">Характеристика</th>
                <th scope="col">Значение</th>
              </tr>
            </thead>
            <tbody>
              {VARIABLES.map((variable) => (
                <tr key={variable.id}>
                  <td className="whitespace-nowrap font-medium">{variable.id}</td>
                  <td className="max-w-md">{variable.name}</td>
                  <td className="w-40">
                    <NumberField
                      label={<span className="sr-only">{variable.id}</span>}
                      value={values[variable.id] ?? 0}
                      onChange={(value) => onChange(variable.id, value)}
                      error={errors[`${spec.field}.${variable.id}`]}
                      testId={`${spec.field}-${variable.id}`}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </CardBody>
    </Card>
  );
}
