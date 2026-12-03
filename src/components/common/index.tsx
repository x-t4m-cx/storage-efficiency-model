import type { ReactNode } from 'react';

/** Переиспользуемые элементы интерфейса. */

export function Card({ children, className = '' }: { children: ReactNode; className?: string }): JSX.Element {
  return <section className={`card ${className}`.trim()}>{children}</section>;
}

export function CardHeader({
  title,
  subtitle,
  actions,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
}): JSX.Element {
  return (
    <div className="card-header">
      <div className="min-w-0">
        <h2 className="card-title">{title}</h2>
        {subtitle ? <p className="card-subtitle">{subtitle}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}

export function CardBody({ children, className = '' }: { children: ReactNode; className?: string }): JSX.Element {
  return <div className={`card-body ${className}`.trim()}>{children}</div>;
}

export type Tone = 'neutral' | 'info' | 'ok' | 'warn' | 'danger';

const TONE_CLASSES: Record<Tone, string> = {
  neutral: 'bg-surface-subtle text-ink-muted',
  info: 'bg-accent-soft text-accent',
  ok: 'bg-ok/10 text-ok',
  warn: 'bg-warn/10 text-warn',
  danger: 'bg-danger/10 text-danger',
};

export function StatusBadge({ tone, children, title }: { tone: Tone; children: ReactNode; title?: string }): JSX.Element {
  return (
    <span className={`badge ${TONE_CLASSES[tone]}`} title={title}>
      <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden="true" />
      {children}
    </span>
  );
}

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
}): JSX.Element {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-xl font-semibold tracking-tight text-ink">{title}</h1>
        {description ? <p className="mt-1 max-w-3xl text-sm text-ink-muted">{description}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
  testId,
}: {
  title: string;
  description?: ReactNode;
  action?: ReactNode;
  testId?: string;
}): JSX.Element {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-6 py-12 text-center" data-testid={testId}>
      <p className="text-sm font-semibold text-ink">{title}</p>
      {description ? <p className="max-w-lg text-sm text-ink-muted">{description}</p> : null}
      {action ? <div className="mt-2">{action}</div> : null}
    </div>
  );
}

export function LoadingIndicator({
  label,
  progress,
  testId,
}: {
  label: string;
  progress?: number | null;
  testId?: string;
}): JSX.Element {
  const percent = progress === null || progress === undefined ? null : Math.round(progress * 100);
  return (
    <div className="flex flex-col gap-2" data-testid={testId}>
      <div className="flex items-center gap-2 text-sm text-ink-muted">
        <span className="inline-block h-3 w-3 animate-spin rounded-full border-2 border-accent border-t-transparent" aria-hidden="true" />
        <span>{label}</span>
        {percent !== null ? <span className="tabular-nums text-ink-faint">{percent}%</span> : null}
      </div>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-subtle" role="progressbar" aria-valuenow={percent ?? undefined} aria-valuemin={0} aria-valuemax={100}>
        <div
          className={`h-full rounded-full bg-accent transition-all ${percent === null ? 'w-1/3 animate-pulse' : ''}`}
          style={percent === null ? undefined : { width: `${percent}%` }}
        />
      </div>
    </div>
  );
}

export function ErrorPanel({
  title = 'Ошибка',
  message,
  onRetry,
  retryLabel = 'Повторить',
  testId,
}: {
  title?: string;
  message: ReactNode;
  onRetry?: () => void;
  retryLabel?: string;
  testId?: string;
}): JSX.Element {
  return (
    <div className="rounded-lg border border-danger/30 bg-danger/5 px-4 py-3" role="alert" data-testid={testId}>
      <p className="text-sm font-semibold text-danger">{title}</p>
      <div className="mt-1 text-sm text-ink-muted">{message}</div>
      {onRetry ? (
        <button type="button" className="btn-secondary mt-2" onClick={onRetry}>
          {retryLabel}
        </button>
      ) : null}
    </div>
  );
}

export function InfoHint({ text }: { text: string }): JSX.Element {
  return (
    <span
      className="inline-flex h-4 w-4 cursor-help items-center justify-center rounded-full bg-surface-subtle text-[10px] font-bold text-ink-faint"
      title={text}
      aria-label={text}
      role="img"
    >
      i
    </span>
  );
}

/** Постоянное предупреждение о неполноте исходных данных модели. */
export function ModelNotice({ compact = false }: { compact?: boolean }): JSX.Element {
  return (
    <div className="rounded-lg border border-warn/30 bg-warn/5 px-4 py-3 text-sm text-ink" data-testid="model-notice">
      <p className="font-semibold text-warn">Математическая модель восстановлена структурно</p>
      <p className="mt-1 text-ink-muted">
        Уравнения перенесены из документа дословно (14 уравнений, 150 вспомогательных функций, 5 возмущений).
        Однако в источнике <strong>отсутствуют</strong> выражения функций f<sub>k</sub>, значения X<sub>i</sub>*,
        max X<sub>i</sub>*, γ<sub>i</sub>, начальные условия, интервал моделирования, функции ζ<sub>i</sub>(t),
        целевая функция Z(p(t)) и множество планов P.
      </p>
      {compact ? null : (
        <p className="mt-1 text-ink-muted">
          Все числовые значения в приложении помечены как экспериментальные. Полный реестр пробелов — в файле
          <code className="mx-1 rounded bg-surface-subtle px-1 py-0.5 text-xs">docs/model_reference.md</code>, §10.
        </p>
      )}
    </div>
  );
}

export function KpiTile({
  label,
  value,
  hint,
  testId,
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  testId?: string;
}): JSX.Element {
  return (
    <div className="rounded-lg border border-surface-border bg-surface px-4 py-3" data-testid={testId}>
      <p className="text-xs font-medium uppercase tracking-wide text-ink-faint">{label}</p>
      <p className="mt-1 text-lg font-semibold tabular-nums text-ink">{value}</p>
      {hint ? <p className="mt-0.5 text-xs text-ink-muted">{hint}</p> : null}
    </div>
  );
}
