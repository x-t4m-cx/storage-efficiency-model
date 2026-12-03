import { useMemo } from 'react';
import type { SimulationResult, VariableId } from '@/types';
import { VARIABLE_BY_ID } from '@/constants/modelMetadata';
import { PlotlyChart, buildBaseConfig } from './PlotlyChart';
import type { PlotlyTrace } from './PlotlyChart';

/** Палитра из 14 различимых цветов для характеристик X1…X14. */
export const SERIES_COLORS: readonly string[] = [
  '#1f5fa8', '#137a4b', '#a86800', '#b42318', '#6b3fa0', '#0e7490',
  '#a1421b', '#4b7f1f', '#8b1f6b', '#2f4858', '#c2410c', '#0f766e',
  '#7c3aed', '#4d7c0f',
];

function colorFor(variable: VariableId): string {
  const index = Number(variable.slice(1)) - 1;
  return SERIES_COLORS[index % SERIES_COLORS.length] ?? '#1f5fa8';
}

function filterRange(time: readonly number[], low: number, high: number): number[] {
  const indices: number[] = [];
  for (let i = 0; i < time.length; i += 1) {
    const t = time[i] as number;
    if (t >= low - 1e-12 && t <= high + 1e-12) indices.push(i);
  }
  return indices;
}

export interface TimeSeriesChartProps {
  result: SimulationResult;
  variables: readonly VariableId[];
  title?: string;
  /** Временное окно отображения (в единицах времени модели). */
  timeRange?: readonly [number, number];
  height?: number;
  showControlPoints?: boolean;
  testId?: string;
  /** id div Plotly для экспорта в PNG. */
  divId?: string;
}

export function TimeSeriesChart({
  result,
  variables,
  title,
  timeRange,
  height = 440,
  showControlPoints = false,
  testId,
  divId,
}: TimeSeriesChartProps): JSX.Element {
  const { data, layout } = useMemo(() => {
    const time = result.time;
    const first = time[0] ?? 0;
    const last = time[time.length - 1] ?? 1;
    const low = timeRange ? Math.max(first, Math.min(timeRange[0], timeRange[1])) : first;
    const high = timeRange ? Math.min(last, Math.max(timeRange[0], timeRange[1])) : last;
    const indices = filterRange(time, low, high);
    const x = indices.map((index) => time[index] as number);

    const traces: PlotlyTrace[] = variables.map((variable) => {
      const meta = VARIABLE_BY_ID[variable];
      const series = result.series[variable] ?? [];
      return {
        type: 'scatter',
        mode: 'lines',
        name: `${variable} — ${meta?.shortName ?? variable}`,
        x,
        y: indices.map((index) => series[index] ?? Number.NaN),
        line: { width: 2, color: colorFor(variable) },
        hovertemplate: `${variable}: %{y:.5f}<extra></extra>`,
      };
    });

    const shapes = showControlPoints
      ? result.controlPoints.map((point) => ({
          type: 'line',
          x0: point.t,
          x1: point.t,
          yref: 'paper',
          y0: 0,
          y1: 1,
          line: { color: '#c3cfdd', width: 1, dash: 'dot' },
        }))
      : [];

    return {
      data: traces,
      layout: {
        xaxis: { title: { text: 'Время t' }, gridcolor: '#eef2f7', zeroline: false },
        yaxis: { title: { text: 'Значение характеристики' }, gridcolor: '#eef2f7', zeroline: false },
        shapes,
      },
    };
  }, [result, variables, timeRange, showControlPoints]);

  return (
    <PlotlyChart
      data={data}
      layout={layout}
      height={height}
      title={title}
      testId={testId ?? 'time-series-chart'}
      divId={divId}
      config={buildBaseConfig('characteristics')}
    />
  );
}

