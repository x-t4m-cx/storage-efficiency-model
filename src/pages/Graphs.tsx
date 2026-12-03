import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import type { VariableId } from '@/types';
import { VARIABLES, VARIABLE_GROUPS, VARIABLE_GROUP_TITLES } from '@/constants/modelMetadata';
import { useActiveResult, useAppStore } from '@/store/appStore';
import { Card, CardBody, CardHeader, EmptyState, PageHeader, StatusBadge } from '@/components/common';
import { TimeSeriesChart } from '@/components/charts/TimeSeriesChart';
import { downloadPlotlyPng } from '@/components/charts/downloadPng';
import { formatNumber } from '@/utils/format';

/** Вкладка «Графики»: динамика характеристик по реальным результатам расчёта. */
export function Graphs(): JSX.Element {
  const result = useActiveResult();
  const chartVariables = useAppStore((state) => state.settings.chartVariables);
  const setSettings = useAppStore((state) => state.setSettings);
  const [mode, setMode] = useState<'combined' | 'separate'>('combined');
  const [useWindow, setUseWindow] = useState(false);
  const [windowStart, setWindowStart] = useState(0);
  const [windowEnd, setWindowEnd] = useState(1);
  const [pngError, setPngError] = useState<string | null>(null);

  const savePng = (divId: string, fileName: string): void => {
    setPngError(null);
    void downloadPlotlyPng(divId, fileName).catch((error: unknown) => {
      setPngError(error instanceof Error ? error.message : 'Не удалось сохранить график.');
    });
  };

  const selected = useMemo(
    () => chartVariables.filter((id): id is VariableId => VARIABLES.some((variable) => variable.id === id)),
    [chartVariables],
  );

  if (!result) {
    return (
      <div className="flex flex-col gap-5" data-testid="graphs-page">
        <PageHeader title="Графики" description="Динамика характеристик X1…X14 во времени." />
        <Card>
          <EmptyState
            title="Нет данных для построения графиков"
            description="Сначала выполните моделирование на вкладке «Параметры модели» — графики строятся только по реальным результатам Python."
            action={
              <Link to="/parameters" className="btn-primary">
                Перейти к параметрам
              </Link>
            }
          />
        </Card>
      </div>
    );
  }

  const firstTime = result.time[0] ?? 0;
  const lastTime = result.time[result.time.length - 1] ?? 1;
  const timeRange: readonly [number, number] | undefined = useWindow
    ? [Math.max(firstTime, Math.min(windowStart, windowEnd)), Math.min(lastTime, Math.max(windowStart, windowEnd))]
    : undefined;

  const toggleVariable = (id: VariableId): void => {
    const next = selected.includes(id) ? selected.filter((item) => item !== id) : [...selected, id];
    setSettings({ chartVariables: next });
  };

  return (
    <div className="flex flex-col gap-5" data-testid="graphs-page">
      <PageHeader
        title="Графики"
        description="Выберите одну или несколько характеристик. Масштабирование, перемещение и сохранение в PNG доступны на панели инструментов графика."
        actions={<StatusBadge tone="neutral">точек: {result.time.length}</StatusBadge>}
      />

      <Card>
        <CardHeader title="Выбор характеристик" subtitle="Группы взаимосвязанных показателей" />
        <CardBody>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {VARIABLE_GROUPS.map((group) => {
              const groupVariables = VARIABLES.filter((variable) => variable.group === group);
              return (
                <div key={group} className="rounded-lg border border-surface-border p-3">
                  <p className="text-xs font-semibold uppercase tracking-wide text-ink-faint">
                    {VARIABLE_GROUP_TITLES[group]}
                  </p>
                  <div className="mt-2 flex flex-col gap-1">
                    {groupVariables.map((variable) => (
                      <label key={variable.id} className="flex items-center gap-2 text-sm">
                        <input
                          type="checkbox"
                          className="h-4 w-4 rounded border-surface-border text-accent"
                          checked={selected.includes(variable.id)}
                          onChange={() => toggleVariable(variable.id)}
                        />
                        <span className="font-mono text-xs text-ink-faint">{variable.id}</span>
                        <span className="text-ink">{variable.name}</span>
                      </label>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button type="button" className="btn-ghost px-2 py-1 text-xs" onClick={() => setSettings({ chartVariables: VARIABLES.map((variable) => variable.id) })}>
              Выбрать все
            </button>
            <button type="button" className="btn-ghost px-2 py-1 text-xs" onClick={() => setSettings({ chartVariables: [] })}>
              Снять все
            </button>
            <span className="text-xs text-ink-faint">выбрано: {selected.length}</span>
          </div>
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title="Динамика характеристик"
          subtitle="Значения получены из Python-модели (SciPy) в Web Worker"
          actions={
            <>
              <button type="button" className="btn-secondary" onClick={() => savePng('characteristics-chart', 'characteristics')}>
                Сохранить PNG
              </button>
              <button
                type="button"
                className={mode === 'combined' ? 'btn-primary' : 'btn-secondary'}
                onClick={() => setMode('combined')}
              >
                Один график
              </button>
              <button
                type="button"
                className={mode === 'separate' ? 'btn-primary' : 'btn-secondary'}
                onClick={() => setMode('separate')}
              >
                Отдельные графики
              </button>
            </>
          }
        />
        <CardBody>
          <label className="mb-3 flex flex-wrap items-center gap-2 text-xs text-ink-muted">
            <input type="checkbox" checked={useWindow} onChange={(event) => setUseWindow(event.target.checked)} />
            Ограничить временное окно
            {useWindow ? (
              <>
                <input
                  type="text"
                  inputMode="decimal"
                  className="field-input w-24"
                  value={windowStart}
                  onChange={(event) => setWindowStart(Number(event.target.value.replace(',', '.')) || firstTime)}
                />
                <span>—</span>
                <input
                  type="text"
                  inputMode="decimal"
                  className="field-input w-24"
                  value={windowEnd}
                  onChange={(event) => setWindowEnd(Number(event.target.value.replace(',', '.')) || lastTime)}
                />
                <span className="text-ink-faint">
                  допустимо: {formatNumber(firstTime, 3)} … {formatNumber(lastTime, 3)}
                </span>
              </>
            ) : null}
          </label>

          {selected.length === 0 ? (
            <EmptyState title="Характеристики не выбраны" description="Отметьте хотя бы одну характеристику выше." />
          ) : mode === 'combined' ? (
            <TimeSeriesChart
              result={result}
              variables={selected}
              timeRange={timeRange}
              showControlPoints
              height={480}
              divId="characteristics-chart"
            />
          ) : (
            <div className="grid gap-4 xl:grid-cols-2">
              {selected.map((id) => (
                <div key={id} className="rounded-lg border border-surface-border p-2">
                  <div className="flex items-center justify-between gap-2 px-1 pb-1">
                    <p className="text-xs font-semibold text-ink-muted">
                      {id} — {VARIABLES.find((variable) => variable.id === id)?.name}
                    </p>
                    <button
                      type="button"
                      className="btn-ghost px-2 py-0.5 text-xs"
                      onClick={() => savePng(`chart-${id}`, `characteristic-${id}`)}
                    >
                      PNG
                    </button>
                  </div>
                  <TimeSeriesChart
                    result={result}
                    variables={[id]}
                    timeRange={timeRange}
                    height={260}
                    testId={`chart-${id}`}
                    divId={`chart-${id}`}
                  />
                </div>
              ))}
            </div>
          )}
          {pngError ? <p className="mt-2 text-xs text-danger">{pngError}</p> : null}
        </CardBody>
      </Card>
    </div>
  );
}
