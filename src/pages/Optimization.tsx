import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import type { VariableId } from '@/types';
import { VARIABLES } from '@/constants/modelMetadata';
import { useActiveParameters, useActiveResult } from '@/store/appStore';
import { Card, CardBody, CardHeader, EmptyState, PageHeader, StatusBadge } from '@/components/common';
import { NumberField } from '@/components/forms';
import { formatNumber } from '@/utils/format';
import {
  createPlan,
  experimentalDeviationObjective,
  hasDocumentObjective,
  loadPlans,
  savePlans,
  targetsFromParameters,
} from '@/services/optimizationPlans';
import type { OptimizationPlan } from '@/services/optimizationPlans';

/**
 * Вкладка «Оптимизация».
 *
 * Оригинальная целевая функция Z(p(t)) и множество планов P в источнике отсутствуют,
 * поэтому оптимизация по авторской модели не выполняется. Интерфейс позволяет задать
 * целевые значения, веса и планы мероприятий, а также показывает ЯВНО ПОМЕЧЕННЫЙ
 * экспериментальный индикатор отклонения текущего состояния. Запуск оптимизации
 * заблокирован до появления математических выражений.
 */
export function Optimization(): JSX.Element {
  const result = useActiveResult();
  const parameters = useActiveParameters();
  const [targets, setTargets] = useState<Record<VariableId, number>>(() => targetsFromParameters(parameters));
  const [weights, setWeights] = useState<Record<VariableId, number>>(() => ({ ...parameters.weights }));
  const [plans, setPlans] = useState<OptimizationPlan[]>(() => loadPlans());
  const [planName, setPlanName] = useState('');
  const [message, setMessage] = useState<string | null>(null);

  const documentObjective = hasDocumentObjective();

  const deviation = useMemo(() => {
    if (!result) return null;
    return experimentalDeviationObjective.evaluate({ result, targets, weights });
  }, [result, targets, weights]);

  const addPlan = (): void => {
    const name = planName.trim();
    if (!name) {
      setMessage('Укажите название плана мероприятий.');
      return;
    }
    const next = [...plans, createPlan(name)];
    savePlans(next);
    setPlans(next);
    setPlanName('');
    setMessage(null);
  };

  const removePlan = (id: string): void => {
    const next = plans.filter((plan) => plan.id !== id);
    savePlans(next);
    setPlans(next);
  };

  return (
    <div className="flex flex-col gap-5" data-testid="optimization-page">
      <PageHeader
        title="Оптимизация"
        description="Задание целевых значений, весов и планов мероприятий. Расчёт оптимизации возможен только после восстановления целевой функции и множества планов из научной работы."
        actions={<StatusBadge tone="warn">целевая функция отсутствует в источнике</StatusBadge>}
      />

      <div className="rounded-lg border border-warn/30 bg-warn/5 px-4 py-3 text-sm text-ink">
        <p className="font-semibold text-warn">Оптимизация по оригинальной модели не выполняется</p>
        <p className="mt-1 text-ink-muted">
          В документе определены только обозначения: целевая функция <strong>Z(p(t))</strong> и множество планов
          мероприятий <strong>p(t) ∈ P</strong>. Их выражения отсутствуют (docs/model_reference.md, §10, M9–M10).
          Поэтому кнопка запуска оптимизации недоступна, а вместо целевой функции показывается отдельно
          помеченный экспериментальный индикатор отклонения.
        </p>
      </div>

      <Card>
        <CardHeader
          title="Целевые значения и веса"
          subtitle="По умолчанию взяты из рекомендованных значений Xi* и весов γi активной реализации"
          actions={
            <button
              type="button"
              className="btn-secondary"
              onClick={() => {
                setTargets(targetsFromParameters(parameters));
                setWeights({ ...parameters.weights });
              }}
            >
              Взять из параметров модели
            </button>
          }
        />
        <CardBody>
          <div className="scroll-thin max-h-80 overflow-auto">
            <table className="table-base">
              <thead>
                <tr>
                  <th scope="col">Обозн.</th>
                  <th scope="col">Характеристика</th>
                  <th scope="col">Целевое значение</th>
                  <th scope="col">Вес γi</th>
                </tr>
              </thead>
              <tbody>
                {VARIABLES.map((variable) => (
                  <tr key={variable.id}>
                    <td className="font-medium">{variable.id}</td>
                    <td>{variable.name}</td>
                    <td className="w-40">
                      <NumberField
                        label={<span className="sr-only">цель {variable.id}</span>}
                        value={targets[variable.id] ?? 0}
                        onChange={(value) => setTargets((current) => ({ ...current, [variable.id]: value }))}
                        testId={`target-${variable.id}`}
                      />
                    </td>
                    <td className="w-40">
                      <NumberField
                        label={<span className="sr-only">вес {variable.id}</span>}
                        value={weights[variable.id] ?? 1}
                        onChange={(value) => setWeights((current) => ({ ...current, [variable.id]: value }))}
                        testId={`weight-${variable.id}`}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Планы мероприятий" subtitle="Локальный список; мероприятия не связаны с правыми частями уравнений" />
        <CardBody>
          <div className="flex flex-wrap items-end gap-2">
            <label className="flex flex-col gap-1 text-sm">
              <span className="field-label">Название плана</span>
              <input
                type="text"
                className="field-input w-72"
                value={planName}
                placeholder="Например: план повышения надёжности"
                onChange={(event) => setPlanName(event.target.value)}
              />
            </label>
            <button type="button" className="btn-secondary" onClick={addPlan}>
              Добавить план
            </button>
            {message ? <span className="text-xs text-danger">{message}</span> : null}
          </div>

          {plans.length === 0 ? (
            <div className="mt-3">
              <EmptyState title="Планы не созданы" description="Добавьте план мероприятий — он сохранится в браузере." />
            </div>
          ) : (
            <ul className="mt-3 divide-y divide-surface-border">
              {plans.map((plan) => (
                <li key={plan.id} className="flex items-center justify-between gap-3 py-2">
                  <div>
                    <p className="text-sm font-medium text-ink">{plan.name}</p>
                    <p className="text-xs text-ink-faint">
                      создан {new Date(plan.createdAt).toLocaleString('ru-RU')} · мероприятий: {plan.measures.length}
                    </p>
                  </div>
                  <button type="button" className="btn-ghost px-2 py-1 text-xs text-danger" onClick={() => removePlan(plan.id)}>
                    Удалить
                  </button>
                </li>
              ))}
            </ul>
          )}
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Оценка целевой функции" subtitle="Оригинальная Z(p(t)) не может быть вычислена" />
        <CardBody>
          <div className="flex flex-col gap-3" data-testid="optimization-unavailable">
            <div className="rounded-lg border border-danger/30 bg-danger/5 px-3 py-2 text-sm text-danger">
              Целевая функция Z(p(t)) и множество планов P отсутствуют в источнике — оптимизация невозможна.
            </div>
            <button type="button" className="btn-primary w-fit" disabled title="Выражение целевой функции отсутствует в документе">
              Запустить оптимизацию
            </button>
            <p className="text-xs text-ink-faint">
              {documentObjective
                ? 'Оригинальная целевая функция подключена.'
                : 'Реестр целевых функций содержит только экспериментальный индикатор.'}
            </p>

            <div className="mt-2 rounded-lg border border-surface-border bg-surface-muted p-3">
              <p className="text-sm font-semibold text-ink">
                Экспериментальный индикатор отклонения{' '}
                <StatusBadge tone="warn">не является целевой функцией работы</StatusBadge>
              </p>
              <p className="mt-1 text-xs text-ink-muted">{experimentalDeviationObjective.description}</p>
              <p className="mt-2 text-lg font-semibold tabular-nums text-ink" data-testid="experimental-deviation">
                {!result ? '— (нет результата расчёта)' : deviation === null ? '—' : formatNumber(deviation, 6)}
              </p>
              {!result ? (
                <Link to="/parameters" className="btn-secondary mt-2">
                  Выполнить моделирование
                </Link>
              ) : null}
            </div>
          </div>
        </CardBody>
      </Card>
    </div>
  );
}
