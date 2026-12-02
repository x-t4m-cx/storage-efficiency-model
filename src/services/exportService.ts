/**
 * Экспорт результатов моделирования: CSV с числовыми рядами, JSON с полной
 * конфигурацией и автономный HTML-отчёт. Всё выполняется в браузере, без сервера.
 *
 * Данные не подменяются: в файлы попадают только реальные параметры из интерфейса
 * и реальные результаты расчёта. Если каких-то исходных данных модели нет в
 * документе-источнике (docs/model_reference.md, §7, §10), это явно помечается в JSON
 * и в HTML-отчёте, а не заполняется вымышленными числами.
 */

import type {
  AuxiliaryMode,
  ControlPoint,
  DisturbanceId,
  DisturbanceShape,
  MissingDataItem,
  ModelInfo,
  ModelParameters,
  SimulationDiagnostics,
  SimulationMeta,
  SimulationStatus,
  SolverMethod,
  VariableId,
} from '@/types';
import { DISTURBANCE_IDS, VARIABLE_IDS } from '@/types';
import {
  AUXILIARY_MODE_OPTIONS,
  DISTURBANCE_BY_ID,
  DISTURBANCE_SHAPES,
  SOLVER_METHODS,
  VARIABLES,
} from '@/constants/modelMetadata';
import {
  EMPTY_VALUE,
  formatDateTime,
  formatDuration,
  formatInteger,
  formatNumber,
  formatNumberPlain,
} from '@/utils/format';
import type { ExportInput, ExportService } from './contracts';

// ---------------------------------------------------------------------------
// Константы форматов
// ---------------------------------------------------------------------------

/** Название приложения — используется в заголовках файлов. */
const APP_NAME = 'Моделирование характеристик эффективности ПО хранилищ данных';

/** Краткое описание приложения для JSON-экспорта. */
const APP_DESCRIPTION =
  'Клиентское браузерное веб-приложение для моделирования 14 характеристик эффективности ' +
  'программного обеспечения хранилищ данных методом системной динамики (React + Pyodide).';

/** Маркер формата JSON-экспорта. */
const EXPORT_FORMAT = 'storage-efficiency-model-export' as const;

/** Версия формата JSON-экспорта. */
const EXPORT_VERSION = 1;

/** Символ BOM в начале CSV — чтобы Excel открывал файл в UTF-8. */
const CSV_BOM = '\uFEFF';

/** Разделитель CSV (точка с запятой — стандарт для русской локали Excel). */
const CSV_DELIMITER = ';';

/** Конец строки CSV (CRLF по RFC 4180). */
const CSV_NEWLINE = '\r\n';

/** Количество значащих цифр в числовых ячейках CSV. */
const CSV_SIGNIFICANT_DIGITS = 8;

/** Количество знаков после запятой в таблицах HTML-отчёта. */
const HTML_VALUE_DIGITS = 6;

/** Пояснение о происхождении числовых параметров (docs/model_reference.md, §7, §10). */
const PARAMETER_SOURCE_NOTE =
  'В документе-источнике отсутствуют числовые значения коэффициентов, начальных условий ' +
  'и параметров (docs/model_reference.md, §7 и §10). Все числовые значения в этом экспорте ' +
  'заданы пользователем и являются экспериментальными (source: "assumed"), а не исходными ' +
  'данными автора модели.';

/** Пояснение о функциях возмущений. */
const DISTURBANCE_SOURCE_NOTE =
  'Функции внешних возмущений ζi(t) в документе-источнике не заданы (известны только смысл ' +
  'и диапазон ζi ∈ [0;1]). Выбранные пользователем формы и их параметры экспериментальны.';

/** Пояснение, если вычислительное ядро не передало реестр отсутствующих данных. */
const MISSING_DATA_FALLBACK_NOTE =
  'Реестр отсутствующих данных не передан вычислительным ядром. Перечень недостающих исходных ' +
  'данных модели приведён в документации: docs/model_reference.md, §7 и §10.';

/** Пояснение о клиентском характере экспорта. */
const CLIENT_SIDE_NOTE =
  'Экспорт сформирован в браузере пользователя; приложение не передаёт данные на сервер.';

// ---------------------------------------------------------------------------
// Описание JSON-документа
// ---------------------------------------------------------------------------

interface ExportDisturbanceAnnotation {
  readonly id: DisturbanceId;
  readonly name: string;
  readonly symbol: string;
  readonly shape: DisturbanceShape;
  readonly shapeLabel: string;
  readonly formula: string;
  readonly params: Readonly<Record<string, number>>;
}

interface ParameterAnnotations {
  /** Все числовые значения — экспериментальные (в источнике чисел нет). */
  readonly source: 'assumed';
  readonly note: string;
  readonly auxiliaryMode: {
    readonly value: AuxiliaryMode;
    readonly label: string;
    readonly description: string;
  };
  readonly solver: { readonly method: SolverMethod; readonly label: string };
  readonly disturbances: readonly ExportDisturbanceAnnotation[];
}

interface ExportResults {
  readonly time: readonly number[];
  readonly series: Readonly<Record<VariableId, readonly number[]>>;
  readonly disturbances: Readonly<Record<DisturbanceId, readonly number[]>>;
  readonly controlPoints: readonly ControlPoint[];
  readonly diagnostics: SimulationDiagnostics | null;
  readonly meta: SimulationMeta | null;
}

interface ExportDocument {
  readonly format: typeof EXPORT_FORMAT;
  readonly version: number;
  readonly exportedAt: string;
  readonly application: { readonly name: string; readonly description: string };
  readonly implementation: { readonly name: string };
  readonly status: SimulationStatus;
  readonly message: string;
  readonly parameters: ModelParameters;
  readonly parameterAnnotations: ParameterAnnotations;
  readonly model: ModelInfo | null;
  readonly missingData: readonly MissingDataItem[];
  readonly notes: readonly string[];
  readonly results: ExportResults;
}

// ---------------------------------------------------------------------------
// Общие помощники представления
// ---------------------------------------------------------------------------

/** Экранирует текст для вставки в HTML (в том числе в значения атрибутов). */
function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Форматирует число для таблиц отчёта; отсутствующее значение — «—». */
function numberText(value: number | undefined, digits: number = 4): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) return EMPTY_VALUE;
  return formatNumber(value, digits);
}

/** Информация о форме возмущения (с безопасным запасным вариантом). */
function disturbanceShapeInfo(shape: DisturbanceShape): { label: string; formula: string } {
  const spec = DISTURBANCE_SHAPES.find((item) => item.shape === shape);
  return spec ? { label: spec.label, formula: spec.formula } : { label: shape, formula: EMPTY_VALUE };
}

/** Человекочитаемое название метода интегрирования. */
function solverMethodLabel(method: SolverMethod): string {
  return SOLVER_METHODS.find((item) => item.value === method)?.label ?? method;
}

/** Название и описание режима вспомогательных функций. */
function auxiliaryModeInfo(mode: AuxiliaryMode): {
  value: AuxiliaryMode;
  label: string;
  description: string;
} {
  const option = AUXILIARY_MODE_OPTIONS.find((item) => item.value === mode);
  return {
    value: mode,
    label: option?.label ?? mode,
    description: option?.description ?? '',
  };
}

/** Сортирует идентификаторы функций f1…f150 в естественном порядке (f2 < f10). */
function sortFunctionIds(ids: readonly string[]): string[] {
  return ids.slice().sort((left, right) => {
    const leftNumber = Number(left.replace(/\D+/g, ''));
    const rightNumber = Number(right.replace(/\D+/g, ''));
    if (Number.isFinite(leftNumber) && Number.isFinite(rightNumber) && leftNumber !== rightNumber) {
      return leftNumber - rightNumber;
    }
    return left.localeCompare(right);
  });
}

/** Возвращает значение массива по индексу или undefined (без исключения). */
function arrayAt(values: readonly number[] | undefined, index: number): number | undefined {
  if (!Array.isArray(values)) return undefined;
  return values[index];
}

// ---------------------------------------------------------------------------
// CSV
// ---------------------------------------------------------------------------

/** Экранирует текстовую ячейку CSV: поля с `;`, кавычками и переводами строк берутся в кавычки. */
function csvEscape(value: string): string {
  if (/[;"\r\n]/.test(value)) return `"${value.replace(/"/g, '""')}"`;
  return value;
}

/** Числовая ячейка CSV: точка как разделитель, без экспоненциальной записи. */
function csvNumber(value: number | undefined): string {
  if (value === undefined) return '';
  return formatNumberPlain(value, CSV_SIGNIFICANT_DIGITS);
}

/** Собирает CSV-текст: BOM, заголовок и по строке на каждый момент времени. */
function buildCsvText(input: ExportInput): string {
  const { result } = input;
  const header = ['time', ...VARIABLE_IDS, ...DISTURBANCE_IDS];
  const lines: string[] = [header.map(csvEscape).join(CSV_DELIMITER)];

  for (let index = 0; index < result.time.length; index += 1) {
    const cells: string[] = [
      csvNumber(result.time[index]),
      ...VARIABLE_IDS.map((id) => csvNumber(arrayAt(result.series[id], index))),
      ...DISTURBANCE_IDS.map((id) => csvNumber(arrayAt(result.disturbances[id], index))),
    ];
    lines.push(cells.join(CSV_DELIMITER));
  }

  return `${CSV_BOM}${lines.join(CSV_NEWLINE)}${CSV_NEWLINE}`;
}

// ---------------------------------------------------------------------------
// JSON
// ---------------------------------------------------------------------------

/** Аннотации к параметрам: какие данные экспериментальные и какие формы выбраны. */
function buildParameterAnnotations(parameters: ModelParameters): ParameterAnnotations {
  return {
    source: 'assumed',
    note: PARAMETER_SOURCE_NOTE,
    auxiliaryMode: auxiliaryModeInfo(parameters.auxiliaryMode),
    solver: {
      method: parameters.solver.method,
      label: solverMethodLabel(parameters.solver.method),
    },
    disturbances: parameters.disturbances.map((config) => {
      const meta = DISTURBANCE_BY_ID[config.id];
      const shape = disturbanceShapeInfo(config.shape);
      return {
        id: config.id,
        name: meta?.name ?? config.id,
        symbol: meta?.symbol ?? config.id,
        shape: config.shape,
        shapeLabel: shape.label,
        formula: shape.formula,
        params: { ...config.params },
      };
    }),
  };
}

/** Пояснения к экспорту: экспериментальность параметров и неполнота источника. */
function buildNotes(input: ExportInput): string[] {
  const notes: string[] = [PARAMETER_SOURCE_NOTE, DISTURBANCE_SOURCE_NOTE];
  if (!input.modelInfo) {
    notes.push(MISSING_DATA_FALLBACK_NOTE);
  }
  notes.push(CLIENT_SIDE_NOTE);
  return notes;
}

/** Полный JSON-документ (без сериализации). */
function buildJsonDocument(input: ExportInput): ExportDocument {
  const { result, parameters } = input;
  return {
    format: EXPORT_FORMAT,
    version: EXPORT_VERSION,
    exportedAt: new Date().toISOString(),
    application: { name: APP_NAME, description: APP_DESCRIPTION },
    implementation: { name: input.implementationName },
    status: result.status,
    message: result.message,
    parameters,
    parameterAnnotations: buildParameterAnnotations(parameters),
    model: input.modelInfo,
    missingData: input.modelInfo?.missingData ?? [],
    notes: buildNotes(input),
    results: {
      time: result.time,
      series: result.series,
      disturbances: result.disturbances,
      controlPoints: result.controlPoints,
      diagnostics: result.diagnostics,
      meta: result.meta,
    },
  };
}

// ---------------------------------------------------------------------------
// HTML-отчёт
// ---------------------------------------------------------------------------

interface TableColumn {
  readonly title: string;
  readonly titleAttribute?: string;
  readonly numeric?: boolean;
}

/** Строит HTML-таблицу; все текстовые значения экранируются. */
function renderTable(options: {
  readonly columns: readonly TableColumn[];
  readonly rows: readonly (readonly string[])[];
  readonly caption?: string;
}): string {
  const headCells = options.columns
    .map((column) => {
      const attribute = column.titleAttribute
        ? ` title="${escapeHtml(column.titleAttribute)}"`
        : '';
      const numericClass = column.numeric ? ' class="num"' : '';
      return `<th scope="col"${numericClass}${attribute}>${escapeHtml(column.title)}</th>`;
    })
    .join('');

  const bodyRows = options.rows
    .map((row) => {
      const cells = options.columns
        .map((column, index) => {
          const value = row[index] ?? '';
          return `<td${column.numeric ? ' class="num"' : ''}>${escapeHtml(value)}</td>`;
        })
        .join('');
      return `<tr>${cells}</tr>`;
    })
    .join('');

  const caption = options.caption ? `<caption>${escapeHtml(options.caption)}</caption>` : '';
  return (
    `<div class="table-wrap"><table>${caption}` +
    `<thead><tr>${headCells}</tr></thead><tbody>${bodyRows}</tbody></table></div>`
  );
}

/** Таблица «показатель — значение». */
function renderInfoTable(rows: readonly (readonly [string, string])[]): string {
  return renderTable({
    columns: [{ title: 'Показатель' }, { title: 'Значение' }],
    rows,
  });
}

/** Заголовок отчёта: название приложения, статус, дата формирования. */
function renderHeader(input: ExportInput, generatedAt: string): string {
  const status = input.result.status;
  const badgeClass = status === 'ok' ? 'badge badge-ok' : 'badge badge-error';
  const statusLabel = status === 'ok' ? 'Расчёт выполнен успешно' : 'Ошибка расчёта';
  return `<header class="report-header">
<h1>${escapeHtml(APP_NAME)}</h1>
<p class="subtitle">Отчёт о результатах моделирования характеристик эффективности программного обеспечения хранилища данных</p>
<p class="generated">Сформирован: ${escapeHtml(generatedAt)}</p>
<p><span class="${badgeClass}">${escapeHtml(statusLabel)}</span></p>
</header>`;
}

/** Предупреждение о неполноте исходных данных модели (docs/model_reference.md, §7, §10). */
function renderMissingDataWarning(modelInfo: ModelInfo | null): string {
  const items = modelInfo?.missingData ?? [];
  const list =
    items.length > 0
      ? `<ul class="missing-list">${items
          .map(
            (item) =>
              `<li><strong>${escapeHtml(item.title)}</strong> (${escapeHtml(item.id)}): ${escapeHtml(
                item.detail,
              )}</li>`,
          )
          .join('')}</ul>`
      : `<p>${escapeHtml(MISSING_DATA_FALLBACK_NOTE)}</p>`;

  return `<div class="warning" role="note">
<h2>Неполнота исходных данных модели</h2>
<p>Часть исходных данных, необходимых для полной реализации математической модели, в документе-источнике отсутствует (docs/model_reference.md, §7 и §10). Приложение восстановило структуру модели, но числовые значения и функции, перечисленные ниже, заданы пользователем и являются экспериментальными.</p>
${list}
</div>`;
}

/** Сведения об эксперименте и версиях вычислительного ядра. */
function renderExperimentSection(input: ExportInput): string {
  const { result, modelInfo, implementationName } = input;
  const meta = result.meta;
  const statusLabel = result.status === 'ok' ? 'Расчёт выполнен успешно' : 'Ошибка расчёта';
  const rows: (readonly [string, string])[] = [
    ['Реализация модели', implementationName],
    ['Статус расчёта', statusLabel],
    ['Сообщение результата', result.message],
    ['Дата и время расчёта', formatDateTime(meta?.computedAt ?? null)],
    ['Версия модели', meta?.modelVersion ?? modelInfo?.modelVersion ?? EMPTY_VALUE],
    ['Версия Python', meta?.pythonVersion ?? EMPTY_VALUE],
    ['Версия NumPy', meta?.numpyVersion ?? EMPTY_VALUE],
    ['Версия SciPy', meta?.scipyVersion ?? EMPTY_VALUE],
    ['Точек на сетке времени', formatInteger(result.time.length)],
  ];
  return `<section class="report-section">
<h2>Сведения об эксперименте</h2>
${renderInfoTable(rows)}
</section>`;
}

/** Раздел параметров модели: начальные значения, рекомендованные, границы, веса. */
function renderParametersSection(parameters: ModelParameters): string {
  const initialRows = VARIABLES.map((variable) => [
    variable.id,
    variable.name,
    numberText(parameters.initialValues[variable.id], HTML_VALUE_DIGITS),
  ]);

  const scaledRows = VARIABLES.map((variable) => [
    variable.id,
    numberText(parameters.recommendedValues[variable.id], HTML_VALUE_DIGITS),
    numberText(parameters.maxRecommendedValues[variable.id], HTML_VALUE_DIGITS),
    numberText(parameters.minValues[variable.id], HTML_VALUE_DIGITS),
    numberText(parameters.maxValues[variable.id], HTML_VALUE_DIGITS),
    numberText(parameters.weights[variable.id], HTML_VALUE_DIGITS),
  ]);

  const mode = auxiliaryModeInfo(parameters.auxiliaryMode);
  const coefficientIds = sortFunctionIds(Object.keys(parameters.auxiliaryCoefficients));
  const coefficientRows = coefficientIds.map((id) => [
    id,
    (parameters.auxiliaryCoefficients[id] ?? [])
      .map((coefficient) => numberText(coefficient, 8))
      .join('; '),
  ]);

  const coefficientsBlock =
    coefficientRows.length > 0
      ? `<h3>Коэффициенты вспомогательных функций</h3>
${renderTable({
  columns: [
    { title: 'Функция' },
    { title: 'Коэффициенты a0; a1; a2; a3' },
  ],
  rows: coefficientRows,
  caption: 'f_k(x) = a0 + a1·x + a2·x² + a3·x³',
})}`
      : '';

  return `<section class="report-section">
<h2>Параметры модели</h2>
<p class="notice">${escapeHtml(PARAMETER_SOURCE_NOTE)}</p>
<h3>Начальные значения Xi(t0)</h3>
${renderTable({
  columns: [
    { title: 'Обозначение' },
    { title: 'Характеристика' },
    { title: 'Начальное значение', numeric: true },
  ],
  rows: initialRows,
})}
<h3>Рекомендованные значения, границы и веса</h3>
${renderTable({
  columns: [
    { title: 'Обозначение' },
    { title: 'Xi*', titleAttribute: 'Рекомендованное значение', numeric: true },
    { title: 'max Xi*', titleAttribute: 'Максимальное рекомендованное значение', numeric: true },
    { title: 'Xi min', titleAttribute: 'Минимально допустимое значение', numeric: true },
    { title: 'Xi max', titleAttribute: 'Максимально допустимое значение', numeric: true },
    { title: 'γi', titleAttribute: 'Весовой коэффициент', numeric: true },
  ],
  rows: scaledRows,
})}
<h3>Режим вспомогательных функций</h3>
<p><strong>${escapeHtml(mode.label)}</strong></p>
<p>${escapeHtml(mode.description)}</p>
${coefficientsBlock}
</section>`;
}

/** Раздел внешних возмущений: форма функции и параметры. */
function renderDisturbancesSection(parameters: ModelParameters): string {
  const sorted = parameters.disturbances
    .slice()
    .sort(
      (left, right) =>
        (DISTURBANCE_BY_ID[left.id]?.index ?? 0) - (DISTURBANCE_BY_ID[right.id]?.index ?? 0),
    );

  const rows = sorted.map((config) => {
    const meta = DISTURBANCE_BY_ID[config.id];
    const shape = disturbanceShapeInfo(config.shape);
    const params = Object.entries(config.params)
      .map(([key, value]) => `${key} = ${numberText(value, HTML_VALUE_DIGITS)}`)
      .join('; ');
    return [
      meta?.symbol ?? config.id,
      meta?.name ?? config.id,
      shape.label,
      shape.formula,
      params || EMPTY_VALUE,
    ];
  });

  return `<section class="report-section">
<h2>Внешние возмущения</h2>
<p class="notice">${escapeHtml(DISTURBANCE_SOURCE_NOTE)}</p>
${renderTable({
  columns: [
    { title: 'Обозначение' },
    { title: 'Название' },
    { title: 'Форма' },
    { title: 'Формула' },
    { title: 'Параметры' },
  ],
  rows,
})}
</section>`;
}

/** Раздел настроек решателя и временного интервала. */
function renderSolverSection(parameters: ModelParameters): string {
  const solver = parameters.solver;
  const rows: (readonly [string, string])[] = [
    ['Метод интегрирования', solverMethodLabel(solver.method)],
    ['Начало интервала t0', numberText(solver.tStart, HTML_VALUE_DIGITS)],
    ['Конец интервала t1', numberText(solver.tEnd, HTML_VALUE_DIGITS)],
    ['Точек равномерной сетки вывода', formatInteger(solver.outputPoints)],
    ['Относительная точность rtol', numberText(solver.rtol, 9)],
    ['Абсолютная точность atol', numberText(solver.atol, 9)],
    [
      'Максимальный шаг интегрирования',
      solver.maxStep === 0 ? 'автоматический выбор решателя (0)' : numberText(solver.maxStep, 9),
    ],
    [
      'Проверка выхода за границы [Xi min; Xi max]',
      parameters.reportRangeViolations ? 'включена' : 'выключена',
    ],
  ];
  return `<section class="report-section">
<h2>Временной интервал и настройки решателя</h2>
${renderInfoTable(rows)}
</section>`;
}

/** Раздел графиков: изображения data:URL или примечание, если они не переданы. */
function renderChartsSection(
  chartImages: readonly { readonly title: string; readonly dataUrl: string }[] | undefined,
): string {
  const images = chartImages ?? [];
  if (images.length === 0) {
    return `<section class="report-section">
<h2>Графики</h2>
<p class="notice">Графики к отчёту не приложены: при формировании отчёта изображения не были переданы. Числовые результаты доступны в таблицах ниже и в CSV-экспорте.</p>
</section>`;
  }
  const figures = images
    .map(
      (image) => `<figure class="chart">
<figcaption>${escapeHtml(image.title)}</figcaption>
<img src="${escapeHtml(image.dataUrl)}" alt="${escapeHtml(image.title)}" />
</figure>`,
    )
    .join('\n');
  return `<section class="report-section">
<h2>Графики</h2>
${figures}
</section>`;
}

/** Таблица пяти контрольных точек. */
function renderControlPointsSection(result: ExportInput['result']): string {
  if (result.controlPoints.length === 0) {
    return `<section class="report-section">
<h2>Контрольные точки</h2>
<p class="notice">В результате расчёта отсутствуют контрольные точки.</p>
</section>`;
  }

  const columns: TableColumn[] = [
    { title: 'k', numeric: true },
    { title: 't', numeric: true },
    ...VARIABLES.map((variable) => ({
      title: variable.id,
      titleAttribute: variable.name,
      numeric: true,
    })),
  ];

  const rows = result.controlPoints.map((point) => [
    formatInteger(point.index),
    numberText(point.t, HTML_VALUE_DIGITS),
    ...VARIABLE_IDS.map((id) => numberText(point.values[id], HTML_VALUE_DIGITS)),
  ]);

  return `<section class="report-section">
<h2>Контрольные точки</h2>
${renderTable({
  columns,
  rows,
  caption: 'tk = t0 + k/4·(t1 − t0), k = 0…4',
})}
</section>`;
}

/** Итоговые (конечные) значения переменных и их минимум/максимум по расчёту. */
function renderFinalValuesSection(result: ExportInput['result']): string {
  const lastIndex = result.time.length - 1;
  if (lastIndex < 0) {
    return `<section class="report-section">
<h2>Итоговые значения</h2>
<p class="notice">В результате расчёта отсутствует временная сетка, итоговые значения недоступны.</p>
</section>`;
  }

  const rows = VARIABLES.map((variable) => {
    const values = result.series[variable.id];
    const finiteValues = Array.isArray(values)
      ? values.filter((value) => typeof value === 'number' && Number.isFinite(value))
      : [];
    const minimum = finiteValues.length > 0 ? Math.min(...finiteValues) : undefined;
    const maximum = finiteValues.length > 0 ? Math.max(...finiteValues) : undefined;
    return [
      variable.id,
      variable.name,
      numberText(arrayAt(values, lastIndex), 8),
      numberText(minimum, 8),
      numberText(maximum, 8),
    ];
  });

  return `<section class="report-section">
<h2>Итоговые значения</h2>
${renderTable({
  columns: [
    { title: 'Обозначение' },
    { title: 'Характеристика' },
    { title: 'Значение в конечный момент', numeric: true },
    { title: 'Минимум по расчёту', numeric: true },
    { title: 'Максимум по расчёту', numeric: true },
  ],
  rows,
  caption: `Конечный момент времени: t = ${numberText(arrayAt(result.time, lastIndex), 8)}`,
})}
</section>`;
}

/** Раздел диагностики решателя: статистика, предупреждения, нарушения границ. */
function renderDiagnosticsSection(
  result: ExportInput['result'],
  parameters: ModelParameters,
): string {
  const diagnostics = result.diagnostics;
  if (!diagnostics) {
    return `<section class="report-section">
<h2>Диагностика расчёта</h2>
<p class="notice">Диагностика расчёта отсутствует: вычислительное ядро не передало сведения о решателе.</p>
</section>`;
  }

  const rows: (readonly [string, string])[] = [
    ['Метод интегрирования', diagnostics.method],
    ['Относительная точность rtol', numberText(diagnostics.rtol, 9)],
    ['Абсолютная точность atol', numberText(diagnostics.atol, 9)],
    ['Вычислений правой части (nfev)', formatInteger(diagnostics.nfev)],
    ['Вычислений матрицы Якоби (njev)', formatInteger(diagnostics.njev)],
    ['LU-разложений (nlu)', formatInteger(diagnostics.nlu)],
    ['Шагов интегрирования', formatInteger(diagnostics.steps)],
    ['Время вычисления', formatDuration(diagnostics.elapsedMs)],
    ['Все значения конечны', diagnostics.finite ? 'да' : 'нет'],
    ['Минимум по всем значениям', numberText(diagnostics.minValue, 8)],
    ['Максимум по всем значениям', numberText(diagnostics.maxValue, 8)],
  ];

  const warningsBlock =
    diagnostics.warnings.length > 0
      ? `<h3>Предупреждения решателя</h3><ul class="warnings">${diagnostics.warnings
          .map((warning) => `<li>${escapeHtml(warning)}</li>`)
          .join('')}</ul>`
      : '<p>Предупреждений решателя нет.</p>';

  let violationsBlock: string;
  if (diagnostics.rangeViolations.length > 0) {
    const violationRows = diagnostics.rangeViolations.map((violation) => [
      violation.variable,
      numberText(violation.t, HTML_VALUE_DIGITS),
      numberText(violation.value, 8),
      violation.bound === 'min' ? 'ниже Xi min' : 'выше Xi max',
    ]);
    violationsBlock = `<h3>Выход значений за допустимые границы</h3>
${renderTable({
  columns: [
    { title: 'Переменная' },
    { title: 't', numeric: true },
    { title: 'Значение', numeric: true },
    { title: 'Граница' },
  ],
  rows: violationRows,
})}`;
  } else {
    violationsBlock = parameters.reportRangeViolations
      ? '<p>Нарушений границ [Xi min; Xi max] не обнаружено.</p>'
      : '<p>Проверка выхода за границы [Xi min; Xi max] отключена пользователем.</p>';
  }

  return `<section class="report-section">
<h2>Диагностика расчёта</h2>
${renderInfoTable(rows)}
${warningsBlock}
${violationsBlock}
</section>`;
}

/** Стили отчёта: встроенные, без внешних ресурсов. */
const REPORT_STYLES = `
:root { color-scheme: light; }
* { box-sizing: border-box; }
body {
  margin: 0;
  padding: 24px;
  background: #f5f7fa;
  color: #1f2933;
  font-family: "Segoe UI", "PT Sans", Arial, sans-serif;
  font-size: 14px;
  line-height: 1.5;
}
.report {
  max-width: 1100px;
  margin: 0 auto;
  background: #ffffff;
  padding: 32px;
  border-radius: 12px;
  box-shadow: 0 1px 3px rgba(15, 23, 42, 0.12);
}
.report-header {
  margin-bottom: 24px;
  padding-bottom: 16px;
  border-bottom: 2px solid #2563eb;
}
h1 { margin: 0 0 8px; font-size: 22px; line-height: 1.3; }
h2 { margin: 0 0 12px; font-size: 17px; color: #1e3a8a; }
h3 { margin: 18px 0 8px; font-size: 15px; color: #334155; }
p { margin: 0 0 10px; }
.subtitle { margin: 0 0 4px; color: #475569; }
.generated { margin: 0 0 12px; color: #64748b; font-size: 13px; }
.badge {
  display: inline-block;
  padding: 2px 10px;
  border-radius: 999px;
  font-weight: 600;
  font-size: 13px;
}
.badge-ok { background: #dcfce7; color: #166534; }
.badge-error { background: #fee2e2; color: #991b1b; }
.report-section { margin-bottom: 28px; }
.table-wrap { overflow-x: auto; margin: 8px 0 16px; }
table {
  border-collapse: collapse;
  width: 100%;
  font-size: 13px;
  background: #ffffff;
}
caption {
  caption-side: top;
  text-align: left;
  color: #475569;
  padding-bottom: 6px;
}
th, td {
  border: 1px solid #dbe3ee;
  padding: 6px 8px;
  text-align: left;
  vertical-align: top;
}
th { background: #eef2f7; font-weight: 600; }
td.num, th.num { text-align: right; font-variant-numeric: tabular-nums; }
tbody tr:nth-child(even) { background: #fafcff; }
.notice {
  background: #f1f5f9;
  border-left: 4px solid #64748b;
  padding: 10px 14px;
  margin: 10px 0;
}
.warning {
  background: #fffbeb;
  border: 1px solid #fde68a;
  border-left: 4px solid #d97706;
  padding: 14px 18px;
  border-radius: 8px;
  margin-bottom: 28px;
}
.warning h2 { color: #92400e; }
.missing-list { margin: 8px 0 0 18px; padding: 0; }
.missing-list li { margin-bottom: 4px; }
ul.warnings { margin: 4px 0 12px 18px; padding: 0; }
.chart { margin: 0 0 18px; text-align: center; }
.chart img { max-width: 100%; height: auto; border: 1px solid #e2e8f0; border-radius: 6px; }
.chart figcaption { margin-bottom: 6px; font-weight: 600; }
.report-footer {
  margin-top: 32px;
  padding-top: 14px;
  border-top: 1px solid #e2e8f0;
  color: #64748b;
  font-size: 12px;
}
@media print {
  body { background: #ffffff; padding: 0; }
  .report { max-width: none; padding: 0; border-radius: 0; box-shadow: none; }
  .report-section { break-inside: avoid; }
}
`.trim();

/** Полный автономный HTML-документ. */
function buildHtmlDocument(input: ExportInput): string {
  const generatedAt = formatDateTime(new Date());
  const modelVersion =
    input.result.meta?.modelVersion ?? input.modelInfo?.modelVersion ?? EMPTY_VALUE;

  return `<!DOCTYPE html>
<html lang="ru">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${escapeHtml(APP_NAME)} — отчёт о моделировании</title>
<style>
${REPORT_STYLES}
</style>
</head>
<body>
<main class="report">
${renderHeader(input, generatedAt)}
${renderMissingDataWarning(input.modelInfo)}
${renderExperimentSection(input)}
${renderParametersSection(input.parameters)}
${renderDisturbancesSection(input.parameters)}
${renderSolverSection(input.parameters)}
${renderChartsSection(input.chartImages)}
${renderControlPointsSection(input.result)}
${renderFinalValuesSection(input.result)}
${renderDiagnosticsSection(input.result, input.parameters)}
<footer class="report-footer">
<p>Отчёт сформирован автоматически в браузере ${escapeHtml(generatedAt)}. ${escapeHtml(
    CLIENT_SIDE_NOTE,
  )}</p>
<p>Версия математической модели: ${escapeHtml(modelVersion)}. Структура модели восстановлена по документу-источнику; отсутствующие исходные данные перечислены в предупреждении выше.</p>
</footer>
</main>
</body>
</html>`;
}

// ---------------------------------------------------------------------------
// Скачивание и имя файла
// ---------------------------------------------------------------------------

/** Убирает из имени файла символы, недопустимые в Windows/macOS/Linux. */
function sanitizeFileNamePart(value: string): string {
  return value
    .replace(/[\\/:*?"<>|]+/g, '-')
    .replace(/\s+/g, '_')
    .replace(/-+/g, '-')
    .replace(/^[.\s_-]+|[.\s_-]+$/g, '');
}

function padNumber(value: number, length = 2): string {
  return String(value).padStart(length, '0');
}

/** Отметка даты и времени для имени файла: YYYY-MM-DD_HH-mm-ss. */
function fileTimestamp(date: Date): string {
  return (
    `${date.getFullYear()}-${padNumber(date.getMonth() + 1)}-${padNumber(date.getDate())}` +
    `_${padNumber(date.getHours())}-${padNumber(date.getMinutes())}-${padNumber(date.getSeconds())}`
  );
}

export const exportService: ExportService = {
  /**
   * CSV (UTF-8 BOM, разделитель `;`): заголовок `time;X1;…;X14;zeta1;…;zeta5`
   * и по строке на каждый момент времени. Числа — с точкой, без экспоненциальной записи.
   */
  buildCsv(input: ExportInput): Blob {
    return new Blob([buildCsvText(input)], { type: 'text/csv;charset=utf-8' });
  },

  /** JSON с полной конфигурацией эксперимента и результатами расчёта. */
  buildJson(input: ExportInput): Blob {
    const document = buildJsonDocument(input);
    return new Blob([JSON.stringify(document, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
  },

  /** Автономный HTML-отчёт: inline CSS, без внешних ресурсов, полностью на русском. */
  buildHtmlReport(input: ExportInput): Blob {
    return new Blob([buildHtmlDocument(input)], { type: 'text/html;charset=utf-8' });
  },

  /**
   * Скачивание Blob через временную ссылку `<a download>`. Ссылка и object URL
   * освобождаются после начала скачивания.
   */
  download(blob: Blob, fileName: string): void {
    if (
      typeof document === 'undefined' ||
      typeof URL === 'undefined' ||
      typeof URL.createObjectURL !== 'function'
    ) {
      throw new Error(
        'Скачивание файлов недоступно: браузерные API (Blob / URL.createObjectURL) не найдены.',
      );
    }
    const objectUrl = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = objectUrl;
    anchor.download = fileName;
    anchor.rel = 'noopener';
    anchor.style.display = 'none';
    document.body.appendChild(anchor);
    try {
      anchor.click();
    } finally {
      document.body.removeChild(anchor);
      // Даём браузеру время начать скачивание, затем освобождаем URL.
      setTimeout(() => {
        URL.revokeObjectURL(objectUrl);
      }, 1000);
    }
  },

  /** Имя файла с отметкой даты и времени: `base_2024-01-02_03-04-05.ext`. */
  buildFileName(base: string, extension: string, date: Date = new Date()): string {
    const safeBase = sanitizeFileNamePart(base) || 'export';
    const safeExtension = sanitizeFileNamePart(extension).replace(/^\.+/, '') || 'dat';
    return `${safeBase}_${fileTimestamp(date)}.${safeExtension}`;
  },
};
