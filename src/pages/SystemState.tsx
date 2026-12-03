import { Link } from 'react-router-dom';
import { useActiveResult } from '@/store/appStore';
import { Card, CardBody, CardHeader, EmptyState, PageHeader, StatusBadge } from '@/components/common';
import { ControlPointsTable } from '@/components/tables/ControlPointsTable';
import { VariablesTable } from '@/components/tables/VariablesTable';
import { formatDateTime, formatDuration, formatNumber } from '@/utils/format';

/** Вкладка «Состояние системы»: пять контрольных точек и итоговые значения. */
export function SystemState(): JSX.Element {
  const result = useActiveResult();

  if (!result) {
    return (
      <div className="flex flex-col gap-5" data-testid="system-state-page">
        <PageHeader title="Состояние системы" description="Значения характеристик в пяти контрольных точках." />
        <Card>
          <EmptyState
            title="Результатов расчёта нет"
            description="Выполните моделирование, чтобы получить значения всех 14 характеристик в контрольных точках."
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

  const diagnostics = result.diagnostics;

  return (
    <div className="flex flex-col gap-5" data-testid="system-state-page">
      <PageHeader
        title="Состояние системы"
        description="Контрольные точки tk = t0 + k/4·(t1 − t0), k = 0…4. Значения получены интерполяцией численного решения."
        actions={
          diagnostics ? (
            <StatusBadge tone={diagnostics.finite ? 'ok' : 'danger'}>
              {diagnostics.finite ? 'решение конечно' : 'обнаружены NaN/Inf'}
            </StatusBadge>
          ) : null
        }
      />

      <Card>
        <CardHeader
          title="Контрольные точки"
          subtitle={`${result.controlPoints.length} точки · ${result.time.length} значений на интервале`}
        />
        <CardBody>
          <ControlPointsTable result={result} />
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Итоговые значения характеристик" subtitle="Начало → конец интервала моделирования" />
        <CardBody>
          <VariablesTable result={result} />
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Диагностика расчёта" subtitle="Данные численного интегратора" />
        <CardBody>
          {diagnostics ? (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Fact label="Метод" value={diagnostics.method} testId="diagnostics-method" />
              <Fact label="Точек на интервале" value={String(result.time.length)} />
              <Fact label="Вычислений правой части" value={String(diagnostics.nfev)} />
              <Fact label="Шагов интегратора" value={String(diagnostics.steps)} />
              <Fact label="Время расчёта" value={formatDuration(diagnostics.elapsedMs)} />
              <Fact label="Мин. значение" value={formatNumber(diagnostics.minValue, 6)} />
              <Fact label="Макс. значение" value={formatNumber(diagnostics.maxValue, 6)} />
              <Fact label="Дата расчёта" value={result.meta ? formatDateTime(result.meta.computedAt) : '—'} />
              <div className="sm:col-span-2 lg:col-span-4">
                <p className="text-xs font-medium uppercase tracking-wide text-ink-faint">Предупреждения</p>
                {diagnostics.warnings.length === 0 ? (
                  <p className="text-sm text-ok">предупреждений нет</p>
                ) : (
                  <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-ink-muted">
                    {diagnostics.warnings.map((warning) => (
                      <li key={warning}>{warning}</li>
                    ))}
                  </ul>
                )}
              </div>
              {diagnostics.rangeViolations.length > 0 ? (
                <div className="sm:col-span-2 lg:col-span-4">
                  <p className="text-xs font-medium uppercase tracking-wide text-warn">
                    Выход за диапазон Xi min/Xi max: {diagnostics.rangeViolations.length} случаев
                  </p>
                  <p className="text-sm text-ink-muted">
                    Значения не обрезаются — модель не задаёт ограничений на диапазон. Первые случаи:{' '}
                    {diagnostics.rangeViolations
                      .slice(0, 4)
                      .map((violation) => `${violation.variable}@t=${formatNumber(violation.t, 3)} (=${formatNumber(violation.value, 3)}, ${violation.bound})`)
                      .join('; ')}
                  </p>
                </div>
              ) : null}
            </div>
          ) : (
            <EmptyState title="Диагностика недоступна" description="Расчёт не сообщил диагностических данных." />
          )}
        </CardBody>
      </Card>
    </div>
  );
}

function Fact({ label, value, testId }: { label: string; value: string; testId?: string }): JSX.Element {
  return (
    <div>
      <p className="text-xs font-medium uppercase tracking-wide text-ink-faint">{label}</p>
      <p className="text-sm font-medium tabular-nums text-ink" data-testid={testId}>
        {value}
      </p>
    </div>
  );
}
