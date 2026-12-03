import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { DisturbanceId } from '@/types';
import { DISTURBANCES, disturbanceShapeSpec } from '@/constants/modelMetadata';
import { useActiveParameters, useActiveResult } from '@/store/appStore';
import { Card, CardBody, CardHeader, EmptyState, PageHeader, StatusBadge } from '@/components/common';
import { DisturbanceChart } from '@/components/charts/DisturbanceChart';
import { downloadPlotlyPng } from '@/components/charts/downloadPng';
import { formatNumber } from '@/utils/format';

/** Вкладка «Внешние возмущения»: пять факторов ζ1…ζ5, их функции и динамика. */
export function Disturbances(): JSX.Element {
  const result = useActiveResult();
  const parameters = useActiveParameters();
  const [compareSelection, setCompareSelection] = useState<DisturbanceId[]>(['zeta1', 'zeta2', 'zeta3']);

  const toggleCompare = (id: DisturbanceId): void => {
    setCompareSelection((current) =>
      current.includes(id) ? current.filter((item) => item !== id) : [...current, id],
    );
  };

  return (
    <div className="flex flex-col gap-5" data-testid="disturbances-page">
      <PageHeader
        title="Внешние возмущения"
        description="Пять факторов внешней среды модели. Все возмущения измеряются в шкале отношений и лежат в диапазоне [0; 1]."
        actions={<StatusBadge tone="warn">функции в источнике отсутствуют</StatusBadge>}
      />

      <div className="rounded-lg border border-warn/30 bg-warn/5 px-4 py-3 text-sm text-ink">
        <p className="font-semibold text-warn">Функции ζi(t) заданы экспериментально</p>
        <p className="mt-1 text-ink-muted">
          В документе указаны только смысл возмущений и их диапазон. Конкретные функции времени и параметры
          отсутствуют, поэтому форма функции выбирается пользователем на вкладке «Параметры модели».
          Графики ниже построены по тем же функциям, что используются при численном интегрировании.
        </p>
      </div>

      {!result ? (
        <Card>
          <EmptyState
            title="Возмущения ещё не рассчитаны"
            description="Выполните моделирование, чтобы увидеть динамику ζ1…ζ5, использованную в расчёте."
            action={
              <Link to="/parameters" className="btn-primary">
                Перейти к параметрам
              </Link>
            }
          />
        </Card>
      ) : (
        <>
          <div className="grid gap-4 xl:grid-cols-2">
            {DISTURBANCES.map((meta) => {
              const config = parameters.disturbances.find((item) => item.id === meta.id);
              const shapeSpec = config ? disturbanceShapeSpec(config.shape) : null;
              return (
                <Card key={meta.id}>
                  <CardHeader
                    title={`${meta.symbol} — ${meta.name}`}
                    subtitle={meta.description}
                    actions={<StatusBadge tone="neutral">{shapeSpec?.label ?? 'форма не задана'}</StatusBadge>}
                  />
                  <CardBody>
                    <p className="mb-1 text-xs text-ink-muted">
                      Функция: <span className="font-mono text-ink">{shapeSpec?.formula ?? '—'}</span>
                    </p>
                    <p className="mb-2 text-xs text-ink-faint">
                      Параметры:{' '}
                      {config
                        ? Object.entries(config.params)
                            .map(([key, value]) => `${key} = ${formatNumber(value, 4)}`)
                            .join(', ')
                        : '—'}
                    </p>
                    <DisturbanceChart result={result} disturbances={[meta.id]} height={260} testId={`disturbance-chart-${meta.id}`} />
                  </CardBody>
                </Card>
              );
            })}
          </div>

          <Card>
            <CardHeader
              title="Сравнение возмущений"
              subtitle="Выберите несколько факторов, чтобы увидеть их на одном графике"
              actions={
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => {
                    void downloadPlotlyPng('disturbance-comparison-chart', 'disturbances-comparison').catch(() => undefined);
                  }}
                >
                  Сохранить PNG
                </button>
              }
            />
            <CardBody>
              <div className="mb-3 flex flex-wrap gap-3">
                {DISTURBANCES.map((meta) => (
                  <label key={meta.id} className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      className="h-4 w-4 rounded border-surface-border text-accent"
                      checked={compareSelection.includes(meta.id)}
                      onChange={() => toggleCompare(meta.id)}
                    />
                    <span className="font-mono text-xs text-ink-faint">{meta.symbol}</span>
                  </label>
                ))}
              </div>
              {compareSelection.length === 0 ? (
                <EmptyState title="Возмущения не выбраны" description="Отметьте хотя бы одно возмущение." />
              ) : (
                <DisturbanceChart
                  result={result}
                  disturbances={compareSelection}
                  height={380}
                  testId="disturbance-comparison-chart"
                  divId="disturbance-comparison-chart"
                />
              )}
            </CardBody>
          </Card>
        </>
      )}
    </div>
  );
}
