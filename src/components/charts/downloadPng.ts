/** Сохранение графика Plotly в PNG через публичный API (window.Plotly.downloadImage). */

interface PlotlyImageApi {
  downloadImage: (
    graphDiv: HTMLElement,
    options: { format: string; filename: string; height: number; width: number; scale: number },
  ) => Promise<string>;
}

/**
 * Экспорт графика в PNG.
 * @param divId идентификатор div графика Plotly (совпадает с props.divId у PlotlyChart)
 */
export async function downloadPlotlyPng(divId: string, fileName: string): Promise<void> {
  const graphDiv = document.getElementById(divId);
  if (!graphDiv) {
    throw new Error('График ещё не построен: контейнер не найден.');
  }
  const plotly = (globalThis as { Plotly?: PlotlyImageApi }).Plotly;
  if (!plotly || typeof plotly.downloadImage !== 'function') {
    throw new Error('Библиотека графиков не загружена. Дождитесь отображения графика и повторите.');
  }
  await plotly.downloadImage(graphDiv, {
    format: 'png',
    filename: fileName,
    height: 900,
    width: 1600,
    scale: 2,
  });
}
