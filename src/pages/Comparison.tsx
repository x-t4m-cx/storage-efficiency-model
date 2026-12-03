import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import type { ImplementationId, VariableId } from '@/types';
import { IMPLEMENTATION_IDS } from '@/types/simulation';
import { VARIABLES } from '@/constants/modelMetadata';
import { useAppStore } from '@/store/appStore';
import { Card, CardBody, CardHeader, EmptyState, PageHeader } from '@/components/common';
import { PlotlyChart, buildBaseConfig } from '@/components/charts/PlotlyChart';
import type { PlotlyTrace } from '@/components/charts/PlotlyChart';
import { formatNumber } from '@/utils/format';

const COMPARISON_COLORS = ['#1f5fa8', '#137a4b', '#a86800', '#b42318', '#6b3fa0'];

/** Вкладка «Сравнение реализаций»: сопоставление параметров и динамики пяти реализаций. */
export function Comparison(): JSX.Element {
  const implementations = useAppStore((state) => state.implementations);
  const results = useAppStore((state) => state.results);
  const [selectedVariable, setSelectedVariable] = useState<VariableId>('X1');

  const available = useMemo(
    () => IMPLEMENTATION_IDS.filter((id) => Boolean(results[id])),
    [results],
  );
  const [chosen, setChosen] = useState<ImplementationId[]>([]);
  const activeIds = chosen.length > 0 ? chosen.filter((id) => available.includes(id)) : available;

  if (available.length < 2) {
    return (
      <div className="flex flex-col gap-5" data-testid="comparison-page">
        <PageHeader title="Сравнение реализаций" description="Сопоставление пяти независимых реализаций модели." />
        <Card>
          <EmptyState
            title="Недостаточно результатов для сравнения"
            description="Выполните моделирование минимум для двух реализаций (переключатель реализаций — на вкладке «Параметры модели»)."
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

  const data: PlotlyTrace[] = activeIds.map((id, index) => {
    const result = results[id];
    return {
      type: 'scatter',
      mode: 'lines',
      name: `Реализация ${id}`,
      x: (result?.time ?? []) as number[],
      y: (result?.series[selectedVariable] ?? []) as number[],
      line: { width: 2, color: COMPARISON_COLORS[index % COMPARISON_COLORS.length] },
      hovertemplate: `Реализация ${id}: %{y:.5f}<extra></extra>`,
    };
  });

  return (
    <div className="flex flex-col gap-5" data-testid="comparison-page">
      <PageHeader
        title="Сравнение реализаций"
        description="Доступны только реализации, для которых выполнен расчёт. Параметры каждой реализации независимы."
      />

      <Card>
        <CardHeader
          title="Выбор реализаций"
          subtitle="Отметьте реализации для сравнения"
          actions={
            <label className="flex items-center gap-2 text-xs text-ink-muted">
              Характеристика
              <select
                className="field-input w-auto"
                value={selectedVariable}
                onChange={(event) => setSelectedVariable(event.target.value as VariableId)}
              >
                {VARIABLES.map((variable) => (
                  <option key={variable.id} value={variable.id}>
                    {variable.id} — {variable.shortName}
                  </option>
                ))}
              </select>
            </label>
          }
        />
        <CardBody>
          <div className="flex flex-wrap gap-3">
            {available.map((id) => (
              <label key={id} className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  className="h-4 w-4 rounded border-surface-border text-accent"
                  checked={activeIds.includes(id)}
                  onChange={() =>
                    setChosen((current) =>
                      current.includes(id) ? current.filter((item) => item !== id) : [...current, id],
                    )
                  }
                />
                Реализация {id}
              </label>
            ))}
          </div>
        </CardBody>
      </Card>

      <Card>
        <CardHeader title={`Динамика ${selectedVariable}`} subtitle="Совмещённые графики выбранных реализаций" />
        <CardBody>
          <PlotlyChart
            data={data}
            height={420}
            layout={{
              xaxis: { title: { text: 'Время t' } },
              yaxis: { title: { text: selectedVariable } },
            }}
            config={buildBaseConfig(`comparison-${selectedVariable}`)}
            testId="comparison-chart"
          />
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Итоговые значения" subtitle="Значения в конце интервала моделирования" />
        <CardBody>
          <div className="scroll-thin overflow-auto">
            <table className="table-base" data-testid="comparison-table">
              <thead>
                <tr>
                  <th scope="col">Характеристика</th>
                  {activeIds.map((id) => (
                    <th key={id} scope="col">
                      Реализация {id}
                    </th>
                  ))}
                  <th scope="col">Разброс</th>
                </tr>
              </thead>
              <tbody>
                {VARIABLES.map((variable) => {
                  const finalValues = activeIds.map((id) => {
                    const points = results[id]?.controlPoints;
                    return points && points.length > 0 ? points[points.length - 1].values[variable.id] : Number.NaN;
                  });
                  const finite = finalValues.filter((value) => Number.isFinite(value));
                  const spread = finite.length > 1 ? Math.max(...finite) - Math.min(...finite) : 0;
                  return (
                    <tr key={variable.id}>
                      <td>
                        <span className="font-medium">{variable.id}</span> — {variable.shortName}
                      </td>
                      {finalValues.map((value, index) => (
                        <td key={`${variable.id}-${activeIds[index]}`} className="tabular-nums">
                          {formatNumber(value, 4)}
                        </td>
                      ))}
                      <td className="tabular-nums text-ink-muted">{formatNumber(spread, 4)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Параметры реализации" subtitle="Сравнение начальных значений и настроек решателя" />
        <CardBody>
          <div className="scroll-thin overflow-auto">
            <table className="table-base">
              <thead>
                <tr>
                  <th scope="col">Параметр</th>
                  {activeIds.map((id) => (
                    <th key={id} scope="col">
                      Реализация {id}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {VARIABLES.map((variable) => (
                  <tr key={`init-${variable.id}`}>
                    <td>
                      X0 {variable.id} — начальное значение
                    </td>
                    {activeIds.map((id) => (
                      <td key={`init-${variable.id}-${id}`} className="tabular-nums">
                        {formatNumber(implementations[id].parameters.initialValues[variable.id], 4)}
                      </td>
                    ))}
                  </tr>
                ))}
                <tr>
                  <td>Вспомогательные функции</td>
                  {activeIds.map((id) => (
                    <td key={`aux-${id}`}>{implementations[id].parameters.auxiliaryMode}</td>
                  ))}
                </tr>
                <tr>
                  <td>Метод интегрирования</td>
                  {activeIds.map((id) => (
                    <td key={`method-${id}`}>{implementations[id].parameters.solver.method}</td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
        </CardBody>
      </Card>
    </div>
  );
}
