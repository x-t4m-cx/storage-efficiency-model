import { HashRouter } from 'react-router-dom';
import { AppShell } from './App';

/**
 * Корневой компонент приложения.
 *
 * Используется HashRouter: приложение публикуется на GitHub Pages как статика без сервера,
 * поэтому адреса вида `.../repo/#/parameters` открываются и обновляются без дополнительной
 * настройки сервера (см. docs/deployment.md). Маршрутизация нужна для прямых ссылок на
 * разделы и для сохранения последнего открытого раздела.
 */
export function App(): JSX.Element {
  return (
    <HashRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <AppShell />
    </HashRouter>
  );
}

export { AppRoutes } from './routes';
