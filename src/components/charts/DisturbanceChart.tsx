import { useMemo } from 'react';
import type { DisturbanceId, SimulationResult } from '@/types';
import { DISTURBANCE_BY_ID } from '@/constants/modelMetadata';
import { PlotlyChart, buildBaseConfig } from './PlotlyChart';
import type { PlotlyTrace } from './PlotlyChart';

const DISTURBANCE_COLORS: Readonly<Record<DisturbanceId, string>> = {
  zeta1: '#1f5fa8',
  zeta2: '#137a4b',
  zeta3: '#b42318',
  zeta4: '#a86800',
  zeta5: '#6b3fa0',
};

export function DisturbanceChart({
  result,
  disturbances,
  title,
  height = 320,
  testId,
  divId,
}: {
  result: SimulationResult;
  disturbances: readonly DisturbanceId[];
  title?: string;
  height?: number;
  testId?: string;
  divId?: string;
}): JSX.Element {
  const { data, layout } = useMemo(() => {
    const traces: PlotlyTrace[] = disturbances.map((id) => {
      const meta = DISTURBANCE_BY_ID[id];
      return {
        type: 'scatter',
        mode: 'lines',
        name: `${meta?.symbol ?? id}`,
        x: result.time as number[],
        y: (result.disturbances[id] ?? []) as number[],
        line: { width: 2, color: DISTURBANCE_COLORS[id] },
        hovertemplate: `${id}: %{y:.5f}<extra></extra>`,
      };
    });
    return {
      data: traces,
      layout: {
        xaxis: { title: { text: 'Время t' }, gridcolor: '#eef2f7', zeroline: false },
        yaxis: { title: { text: 'Значение возмущения ζ(t)' }, range: [0, 1], gridcolor: '#eef2f7', zeroline: false },
        showlegend: disturbances.length > 1,
      },
    };
  }, [result, disturbances]);

  return (
    <PlotlyChart
      data={data}
      layout={layout}
      height={height}
      title={title}
      testId={testId ?? 'disturbance-chart'}
      divId={divId}
      config={buildBaseConfig('disturbances')}
    />
  );
}

