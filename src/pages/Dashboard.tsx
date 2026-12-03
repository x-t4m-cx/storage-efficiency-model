import { Link } from 'react-router-dom';
import { useAppStore } from '@/store/appStore';
import { Card, CardHeader, CardBody, EmptyState, ErrorPanel, KpiTile, LoadingIndicator, ModelNotice, PageHeader, StatusBadge } from '@/components/common';
import { formatDateTime, formatNumber } from '@/utils/format';
import { VARIABLES } from '@/constants/modelMetadata';

/** Главная панель: состояние ядра, итоговые показатели, быстрый старт. */
export function Dashboard(): JSX.Element {
  const implementations = useAppStore((state) => state.implementations);
  const activeId = useAppStore((state) => state.activeImplementationId);
  const results = useAppStore((state) => state.results);
  const computeStatus = useAppStore((state) => state.computeStatus);
  const retryCompute = useAppStore((state) => state.retryCompute);
  const savedRuns = useAppStore((state) => state.savedRuns);
  const lastComputedAt = useAppStore((state) => state.lastComputedAt);
  const modelInfo = useAppStore((state) => state.modelInfo);

  const result = results[activeId];
  const activeRecord = implementations[activeId];
  const integralVariables = VARIABLES.filter((variable) => variable.group === 'integral');
  const qualityVariables = VARIABLES.filter((variable) => variable.id === 'X3' || variable.id === 'X4' || variable.id === 'X5');

  const isBusy = computeStatus.stage !== 'ready' && computeStatus.stage !== 'error';
  const lastValues = result?.controlPoints[result.controlPoints.length - 1]?.values;

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title="Моделирование эффективности ПО хранилищ данных"
        description="Системно-динамическая модель 14 характеристик эффективности программного обеспечения хранилища данных с пятью внешними возмущениями. Расчёт выполняется в браузере: Python + NumPy + SciPy через Pyodide в Web Worker."
        actions={
          <Link to="/parameters" className="btn-primary" data-testid="start-experiment">
            Запустить новый эксперимент
          </Link>
        }
      />

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader
            title="Состояние вычислительного ядра"
            subtitle="Pyodide, NumPy и SciPy загружаются локально из каталога приложения"
            actions={<CoreBadge />}
          />
          <CardBody>
            <div data-testid="compute-status" data-stage={computeStatus.stage} className="text-sm text-ink-muted">
              {computeStatus.message}
            </div>
            {computeStatus.error ? (
              <div className="mt-3">
                <ErrorPanel
                  title="Вычислительное ядро недоступно"
                  message={computeStatus.error}
                  onRetry={() => {
                    void retryCompute().catch(() => undefined);
                  }}
                />
              </div>
            ) : null}
            {isBusy ? (
              <div className="mt-3">
                <LoadingIndicator label={computeStatus.message} progress={computeStatus.progress} />
              </div>
            ) : null}
            {modelInfo ? (
              <p className="mt-3 text-xs text-ink-faint">
                Модель: {modelInfo.modelVersion} · уравнений: {modelInfo.equations.length} · вспомогательных функций:{' '}
                {modelInfo.auxiliaryFunctionCount} · зафиксировано пробелов в источнике: {modelInfo.missingData.length}
              </p>
            ) : null}
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Данные" subtitle="Локальное хранилище браузера (IndexedDB)" />
          <CardBody>
            <dl className="grid grid-cols-2 gap-3 text-sm">
              <div>
                <dt className="text-xs uppercase tracking-wide text-ink-faint">Реализаций</dt>
                <dd className="text-lg font-semibold tabular-nums" data-testid="implementations-count">
                  {Object.keys(implementations).length}
                </dd>
              </div>
              <div>
                <dt className="text-xs uppercase tracking-wide text-ink-faint">Сохранённых расчётов</dt>
                <dd className="text-lg font-semibold tabular-nums">{savedRuns.length}</dd>
              </div>
              <div className="col-span-2">
                <dt className="text-xs uppercase tracking-wide text-ink-faint">Последнее моделирование</dt>
                <dd className="font-medium" data-testid="last-run-date">
                  {lastComputedAt ? formatDateTime(lastComputedAt) : 'ещё не выполнялось'}
                </dd>
              </div>
              <div className="col-span-2">
                <dt className="text-xs uppercase tracking-wide text-ink-faint">Активная реализация</dt>
                <dd className="font-medium">{activeRecord?.name ?? `Реализация ${activeId}`}</dd>
              </div>
            </dl>
          </CardBody>
        </Card>
      </div>

      <Card>
        <CardHeader
          title="Основные итоговые показатели"
          subtitle={result ? 'Значения в конце интервала моделирования' : 'Результатов пока нет'}
          actions={
            result ? (
              <Link to="/state" className="btn-secondary">
                Таблица контрольных точек
              </Link>
            ) : null
          }
        />
        <CardBody>
          {result && lastValues ? (
            <div className="flex flex-col gap-4">
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {integralVariables.map((variable) => (
                  <KpiTile
                    key={variable.id}
                    label={`${variable.id} — ${variable.shortName}`}
                    value={formatNumber(lastValues[variable.id] ?? Number.NaN, 4)}
                    hint={result.meta ? `расчёт ${formatDateTime(result.meta.computedAt)}` : undefined}
                  />
                ))}
                {qualityVariables.map((variable) => (
                  <KpiTile
                    key={variable.id}
                    label={`${variable.id} — ${variable.shortName}`}
                    value={formatNumber(lastValues[variable.id] ?? Number.NaN, 4)}
                  />
                ))}
              </div>
              <div className="text-xs text-ink-muted">
                Статус расчёта: {result.status === 'ok' ? 'успешно' : 'ошибка'}
                {result.diagnostics ? (
                  <>
                    {' '}
                    · метод: {result.diagnostics.method} · точек: {result.time.length} · предупреждений:{' '}
                    {result.diagnostics.warnings.length}
                  </>
                ) : null}
              </div>
            </div>
          ) : (
            <EmptyState
              title="Моделирование ещё не выполнялось"
              description="Задайте параметры и запустите расчёт — итоговые значения появятся здесь."
              action={
                <Link to="/parameters" className="btn-primary">
                  Перейти к параметрам модели
                </Link>
              }
            />
          )}
        </CardBody>
      </Card>

      <ModelNotice />
    </div>
  );
}

function CoreBadge(): JSX.Element {
  const status = useAppStore((state) => state.computeStatus);
  if (status.stage === 'ready') return <StatusBadge tone="ok">готово</StatusBadge>;
  if (status.stage === 'error') return <StatusBadge tone="danger">ошибка</StatusBadge>;
  if (status.stage === 'idle') return <StatusBadge tone="neutral">не инициализировано</StatusBadge>;
  return <StatusBadge tone="info">загрузка</StatusBadge>;
}
