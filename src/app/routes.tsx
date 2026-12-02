import { Navigate, Route, Routes } from 'react-router-dom';
import { Dashboard } from '@/pages/Dashboard';
import { Parameters } from '@/pages/Parameters';
import { Graphs } from '@/pages/Graphs';
import { Disturbances } from '@/pages/Disturbances';
import { SystemState } from '@/pages/SystemState';
import { Comparison } from '@/pages/Comparison';
import { Optimization } from '@/pages/Optimization';

export function AppRoutes(): JSX.Element {
  return (
    <Routes>
      <Route path="/" element={<Dashboard />} />
      <Route path="/parameters" element={<Parameters />} />
      <Route path="/graphs" element={<Graphs />} />
      <Route path="/disturbances" element={<Disturbances />} />
      <Route path="/state" element={<SystemState />} />
      <Route path="/comparison" element={<Comparison />} />
      <Route path="/optimization" element={<Optimization />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
