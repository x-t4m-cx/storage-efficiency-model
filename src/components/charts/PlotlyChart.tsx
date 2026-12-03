import { useEffect, useMemo, useState } from 'react';
import type { ComponentType, CSSProperties } from 'react';
import createPlotlyComponent from 'react-plotly.js/factory';

/**
 * Обёртка над Plotly.js.
 *
 * Библиотека (~4,5 МБ) публикуется как локальный статический ресурс
 * `public/vendor/plotly.min.js` и подключается тегом <script> один раз на всё
 * приложение. Это работает офлайн (никаких CDN) и не раздувает бандл.
 */

export type PlotlyTrace = Record<string, unknown>;

interface PlotParams {
  data: PlotlyTrace[];
  divId?: string;
  layout?: Record<string, unknown>;
  config?: Record<string, unknown>;
  style?: CSSProperties;
  useResizeHandler?: boolean;
  className?: string;
}

type PlotlyComponent = ComponentType<PlotParams>;

export interface PlotlyChartProps {
  data: PlotlyTrace[];
  layout?: Record<string, unknown>;
  config?: Record<string, unknown>;
  className?: string;
  height?: number;
  title?: string;
  testId?: string;
  /** id контейнера — нужен для экспорта графика в PNG. */
  divId?: string;
}

declare global {
  interface Window {
    Plotly?: unknown;
  }
}

const BASE_FONT = {
  family: 'Inter, Segoe UI, system-ui, sans-serif',
  size: 12,
  color: '#14213d',
};

let loaderPromise: Promise<unknown> | null = null;

/** Однократно подгружает локальный plotly.min.js и возвращает глобальный объект Plotly. */
function loadPlotly(): Promise<unknown> {
  if (typeof window !== 'undefined' && window.Plotly) return Promise.resolve(window.Plotly);
  if (loaderPromise) return loaderPromise;

  loaderPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = `${import.meta.env.BASE_URL}vendor/plotly.min.js`;
    script.async = true;
    script.onload = () => {
      if (window.Plotly) resolve(window.Plotly);
      else reject(new Error('plotly.min.js загружен, но объект Plotly не появился.'));
    };
    script.onerror = () => reject(new Error('Не удалось загрузить vendor/plotly.min.js.'));
    document.head.appendChild(script);
  }).catch((error: unknown) => {
    loaderPromise = null;
    throw error;
  });

  return loaderPromise;
}

export function buildBaseLayout(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    font: BASE_FONT,
    paper_bgcolor: 'rgba(0,0,0,0)',
    plot_bgcolor: '#ffffff',
    margin: { l: 56, r: 24, t: 28, b: 48 },
    hovermode: 'x unified',
    legend: { orientation: 'h', y: -0.2, x: 0, font: { size: 11 } },
    xaxis: { gridcolor: '#eef2f7', zerolinecolor: '#dde5ee', linecolor: '#dde5ee', automargin: true },
    yaxis: { gridcolor: '#eef2f7', zerolinecolor: '#dde5ee', linecolor: '#dde5ee', automargin: true },
    ...overrides,
  };
}

export function buildBaseConfig(fileName: string): Record<string, unknown> {
  return {
    responsive: true,
    displaylogo: false,
    scrollZoom: true,
    toImageButtonOptions: { format: 'png', filename: fileName, height: 900, width: 1500, scale: 2 },
    modeBarButtonsToRemove: ['lasso2d', 'select2d', 'autoScale2d'],
    // Панель инструментов показывается при наведении и не перекрывает график.
    displayModeBar: 'hover',
  };
}

export function PlotlyChart({
  data,
  layout,
  config,
  className = '',
  height = 420,
  title,
  testId,
  divId,
}: PlotlyChartProps): JSX.Element {
  const [Plot, setPlot] = useState<PlotlyComponent | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const plotly = await loadPlotly();
        if (!alive) return;
        const component = (createPlotlyComponent as unknown as (value: unknown) => PlotlyComponent)(plotly);
        setPlot(() => component);
      } catch (loadError) {
        if (!alive) return;
        setError(loadError instanceof Error ? loadError.message : 'Не удалось загрузить библиотеку графиков.');
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  const mergedLayout = useMemo(
    () =>
      buildBaseLayout({
        ...layout,
        height,
        autosize: true,
        title: title ? { text: title, font: { size: 13 } } : undefined,
      }),
    [layout, height, title],
  );
  const mergedConfig = useMemo(() => buildBaseConfig('model-chart'), []);
  const style = useMemo<CSSProperties>(() => ({ width: '100%', height: `${height}px` }), [height]);

  if (error) {
    return (
      <div className="flex h-40 items-center justify-center rounded-lg border border-danger/30 bg-danger/5 text-sm text-danger" data-testid="chart-error">
        Не удалось построить график: {error}
      </div>
    );
  }

  if (!Plot) {
    return (
      <div className="flex h-40 items-center justify-center gap-2 rounded-lg border border-surface-border bg-surface-muted text-sm text-ink-muted" data-testid="chart-loading">
        <span className="inline-block h-3 w-3 animate-spin rounded-full border-2 border-accent border-t-transparent" aria-hidden="true" />
        Загрузка библиотеки графиков…
      </div>
    );
  }

  return (
    <div data-testid={testId ?? 'plotly-chart'}>
      <Plot data={data} divId={divId} layout={mergedLayout} config={config ?? mergedConfig} style={style} useResizeHandler className={className} />
    </div>
  );
}

