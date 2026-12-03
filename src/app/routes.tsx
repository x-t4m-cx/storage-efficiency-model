import { Navigate, Route, Routes } from 'react-router-dom';
import { AppShell } from './App';
import { Dashboard } from '@/pages/Dashboard';
import { Parameters } from '@/pages/Parameters';
import { Graphs } from '@/pages/Graphs';
import { Disturbances } from '@/pages/Disturbances';
import { SystemState } from '@/pages/SystemState';
import { Comparison } from '@/pages/Comparison';
import { Optimization } from '@/pages/Optimization';

/**
 * Маршруты приложения. Оболочка (шапка, навигация, футер) — вложенный layout-маршрут,
 * страницы отображаются в его <Outlet />.
 */
export function AppRoutes(): JSX.Element {
  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route path="/" element={<Dashboard />} />
        <Route path="/parameters" element={<Parameters />} />
        <Route path="/graphs" element={<Graphs />} />
        <Route path="/disturbances" element={<Disturbances />} />
        <Route path="/state" element={<SystemState />} />
        <Route path="/comparison" element={<Comparison />} />
        <Route path="/optimization" element={<Optimization />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
