import type { SimulationResult } from '@/types';
import { VARIABLES } from '@/constants/modelMetadata';
import { formatNumber } from '@/utils/format';

/**
 * Таблица итоговых значений характеристик: начальное → конечное значение и изменение.
 */
export function VariablesTable({ result }: { result: SimulationResult }): JSX.Element {
  const first = result.controlPoints[0];
  const last = result.controlPoints[result.controlPoints.length - 1];

  return (
    <div className="scroll-thin overflow-auto">
      <table className="table-base" data-testid="variables-table">
        <thead>
          <tr>
            <th scope="col">Обозн.</th>
            <th scope="col">Характеристика</th>
            <th scope="col">Начало</th>
            <th scope="col">Конец</th>
            <th scope="col">Изменение</th>
          </tr>
        </thead>
        <tbody>
          {VARIABLES.map((variable) => {
            const start = first?.values[variable.id] ?? Number.NaN;
            const end = last?.values[variable.id] ?? Number.NaN;
            const delta = end - start;
            return (
              <tr key={variable.id}>
                <td className="font-medium">{variable.id}</td>
                <td>{variable.name}</td>
                <td className="tabular-nums">{formatNumber(start, 4)}</td>
                <td className="tabular-nums">{formatNumber(end, 4)}</td>
                <td className={`tabular-nums ${delta >= 0 ? 'text-ok' : 'text-danger'}`}>
                  {delta >= 0 ? '+' : '−'}
                  {formatNumber(Math.abs(delta), 4)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
