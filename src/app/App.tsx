import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useEffect, useRef } from 'react';
import { useAppStore } from '@/store/appStore';

const NAV_ITEMS = [
  { to: '/', label: 'Главная', end: true },
  { to: '/parameters', label: 'Параметры модели' },
  { to: '/graphs', label: 'Графики' },
  { to: '/disturbances', label: 'Внешние возмущения' },
  { to: '/state', label: 'Состояние системы' },
  { to: '/comparison', label: 'Сравнение реализаций' },
  { to: '/optimization', label: 'Оптимизация' },
];

export function AppShell(): JSX.Element {
  const bootstrap = useAppStore((state) => state.bootstrap);
  const bootstrapped = useAppStore((state) => state.bootstrapped);
  const computeStatus = useAppStore((state) => state.computeStatus);
  const bootstrapError = useAppStore((state) => state.bootstrapError);
  const setSettings = useAppStore((state) => state.setSettings);
  const lastRoute = useAppStore((state) => state.settings.lastRoute);
  const location = useLocation();
  const navigate = useNavigate();
  const restoredRoute = useRef(false);

  useEffect(() => {
    if (!bootstrapped) void bootstrap();
  }, [bootstrap, bootstrapped]);

  // Восстановление последнего открытого раздела (LocalStorage) — один раз после загрузки.
  useEffect(() => {
    if (!bootstrapped || restoredRoute.current) return;
    restoredRoute.current = true;
    if (lastRoute && lastRoute !== '/' && location.pathname === '/') {
      navigate(lastRoute, { replace: true });
    }
  }, [bootstrapped, lastRoute, location.pathname, navigate]);

  // Сохранение текущего раздела, чтобы он открывался при следующем запуске.
  useEffect(() => {
    if (!bootstrapped) return;
    if (location.pathname !== lastRoute) setSettings({ lastRoute: location.pathname });
  }, [location.pathname, lastRoute, setSettings, bootstrapped]);

  return (
    <div className="min-h-screen bg-surface-muted">
      <header className="border-b border-surface-border bg-surface">
        <div className="mx-auto flex max-w-[1600px] flex-wrap items-center gap-4 px-4 py-3">
          <div>
            <h1 className="text-lg font-semibold tracking-tight">Эффективность ПО хранилищ данных</h1>
            <p className="text-xs text-ink-muted">Системно-динамическая модель, 14 характеристик, 5 возмущений</p>
          </div>
          <div className="ml-auto flex items-center gap-3 text-xs">
            <ComputeBadge />
            {computeStatus.error ? (
              <span className="badge bg-danger/10 text-danger">{computeStatus.error}</span>
            ) : null}
          </div>
        </div>
        <nav className="mx-auto flex max-w-[1600px] flex-wrap gap-1 px-2 pb-2">
          {NAV_ITEMS.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                `rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                  isActive ? 'bg-accent-soft text-accent' : 'text-ink-muted hover:bg-surface-subtle hover:text-ink'
                }`
              }
            >
              {item.label}
            </NavLink>
          ))}
        </nav>
      </header>

      {bootstrapError ? (
        <div className="mx-auto mt-3 max-w-[1600px] px-4">
          <div className="rounded-lg border border-warn/30 bg-warn/5 px-4 py-2 text-sm text-warn">{bootstrapError}</div>
        </div>
      ) : null}

      <main className="mx-auto max-w-[1600px] px-4 py-5" data-route={location.pathname}>
        <Outlet />
      </main>

      <footer className="mx-auto max-w-[1600px] px-4 pb-8 pt-2 text-xs text-ink-faint">
        Модель восстановлена структурно по документу «Моделирование характеристик хранилищ данных»;
        часть исходных данных отсутствует — см. docs/model_reference.md.
      </footer>
    </div>
  );
}

function ComputeBadge(): JSX.Element {
  const status = useAppStore((state) => state.computeStatus);
  const tone: Record<string, string> = {
    ready: 'bg-ok/10 text-ok',
    error: 'bg-danger/10 text-danger',
    idle: 'bg-surface-subtle text-ink-muted',
  };
  return (
    <span className={`badge ${tone[status.stage] ?? 'bg-accent-soft text-accent'}`} title={status.message}>
      <span className="h-1.5 w-1.5 rounded-full bg-current" />
      {status.message}
    </span>
  );
}

