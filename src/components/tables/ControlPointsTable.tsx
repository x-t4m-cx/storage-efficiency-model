import { useMemo, useState } from 'react';
import type { SimulationResult, VariableId } from '@/types';
import { VARIABLES } from '@/constants/modelMetadata';
import { formatNumber } from '@/utils/format';

const CONTROL_POINT_TITLES = [
  'Начало моделирования',
  'Первая четверть интервала',
  'Середина интервала',
  'Третья четверть интервала',
  'Конец моделирования',
];

const VARIABLE_IDS: readonly VariableId[] = VARIABLES.map((variable) => variable.id);

function toCsv(result: SimulationResult): string {
  const header = ['Точка', 't', ...VARIABLE_IDS].join(';');
  const rows = result.controlPoints.map((point, index) => {
    const values = VARIABLE_IDS.map((id) => String(point.values[id]));
    return [String(index + 1), String(point.t), ...values].join(';');
  });
  return `\uFEFF${[header, ...rows].join('\r\n')}\r\n`;
}

function downloadCsv(result: SimulationResult): void {
  const blob = new Blob([toCsv(result)], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `control-points-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/**
 * Таблица значений всех 14 характеристик в пяти контрольных точках
 * tk = t0 + k/4·(t1 − t0), k = 0…4.
 */
export function ControlPointsTable({ result }: { result: SimulationResult }): JSX.Element {
  const [sortBy, setSortBy] = useState<VariableId | 'time'>('time');
  const [descending, setDescending] = useState(false);
  const [showDelta, setShowDelta] = useState(false);

  const rows = useMemo(() => {
    const points = [...result.controlPoints];
    if (sortBy === 'time') {
      points.sort((a, b) => (descending ? b.t - a.t : a.t - b.t));
    } else {
      points.sort((a, b) => {
        const left = a.values[sortBy] ?? 0;
        const right = b.values[sortBy] ?? 0;
        return descending ? right - left : left - right;
      });
    }
    return points;
  }, [result.controlPoints, sortBy, descending]);

  const first = result.controlPoints[0];
  const last = result.controlPoints[result.controlPoints.length - 1];

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2 text-xs text-ink-muted">
          Сортировать точки по
          <select
            className="field-input w-auto"
            value={sortBy}
            onChange={(event) => setSortBy(event.target.value as VariableId | 'time')}
          >
            <option value="time">времени</option>
            {VARIABLE_IDS.map((id) => (
              <option key={id} value={id}>
                {id}
              </option>
            ))}
          </select>
        </label>
        <button type="button" className="btn-ghost px-2 py-1 text-xs" onClick={() => setDescending((value) => !value)}>
          {descending ? 'По убыванию ↓' : 'По возрастанию ↑'}
        </button>
        <label className="flex items-center gap-2 text-xs text-ink-muted">
          <input type="checkbox" checked={showDelta} onChange={(event) => setShowDelta(event.target.checked)} />
          Показывать изменение относительно начала
        </label>
        <button
          type="button"
          className="btn-secondary ml-auto"
          data-testid="export-control-points-csv"
          onClick={() => downloadCsv(result)}
        >
          Экспорт CSV
        </button>
      </div>

      <div className="scroll-thin max-h-[70vh] overflow-auto">
        <table className="table-base" data-testid="control-points-table">
          <caption className="sr-only">
            Значения характеристик X1–X14 в пяти контрольных точках
          </caption>
          <thead>
            <tr>
              <th scope="col">Точка</th>
              <th scope="col">t</th>
              {VARIABLE_IDS.map((id) => (
                <th key={id} scope="col" title={VARIABLES.find((variable) => variable.id === id)?.name}>
                  {id}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((point, rowIndex) => (
              <tr key={point.index} data-control-point={point.index}>
                <th scope="row" className="whitespace-nowrap text-left font-medium">
                  <span className="tabular-nums text-ink-faint">{rowIndex + 1}. </span>
                  {CONTROL_POINT_TITLES[point.index] ?? `Точка ${point.index + 1}`}
                </th>
                <td className="tabular-nums">{formatNumber(point.t, 4)}</td>
                {VARIABLE_IDS.map((id) => {
                  const value = point.values[id];
                  const base = first?.values[id] ?? value;
                  const delta = value - base;
                  const showAsDelta = showDelta && point.index !== 0;
                  return (
                    <td key={id} className="tabular-nums">
                      {formatNumber(value, 4)}
                      {showAsDelta ? (
                        <span className={`ml-1 text-xs ${delta >= 0 ? 'text-ok' : 'text-danger'}`}>
                          {delta >= 0 ? '+' : '−'}
                          {formatNumber(Math.abs(delta), 3)}
                        </span>
                      ) : null}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
          {last && first ? (
            <tfoot>
              <tr className="bg-surface-subtle font-medium">
                <th scope="row" className="text-left" colSpan={2}>
                  Изменение за интервал
                </th>
                {VARIABLE_IDS.map((id) => {
                  const delta = (last.values[id] ?? 0) - (first.values[id] ?? 0);
                  return (
                    <td key={id} className={`tabular-nums ${delta >= 0 ? 'text-ok' : 'text-danger'}`}>
                      {delta >= 0 ? '+' : '−'}
                      {formatNumber(Math.abs(delta), 4)}
                    </td>
                  );
                })}
              </tr>
            </tfoot>
          ) : null}
        </table>
      </div>
    </div>
  );
}
