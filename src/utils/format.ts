/**
 * Единые функции форматирования чисел и дат — для интерфейса и для экспорта.
 *
 * Правила:
 *  - интерфейс использует локаль ru-RU: десятичный разделитель — запятая,
 *    разделитель групп — неразрывный пробел (`formatNumber`, `formatPercent`);
 *  - CSV-экспорт обязан использовать точку как десятичный разделитель и не содержать
 *    экспоненциальной записи вида `1e-5`, поэтому для него предусмотрена отдельная
 *    функция `formatNumberPlain`;
 *  - модуль не зависит ни от React, ни от браузерных API, поэтому его можно
 *    использовать в сервисах, в отчётах и в тестах.
 *
 * Модуль намеренно не содержит «магических» значений: точность задаётся параметром.
 */

/** Локаль интерфейса. */
export const RU_LOCALE = 'ru-RU';

/** Число знаков после запятой по умолчанию для интерфейса. */
export const DEFAULT_FRACTION_DIGITS = 4;

/** Максимальное число знаков после запятой, поддерживаемое Intl.NumberFormat. */
const MAX_FRACTION_DIGITS = 20;

/** Значение, отображаемое для отсутствующего числа. */
export const EMPTY_VALUE = '—';

/** true, если значение — конечное число (не NaN и не ±Infinity). */
export function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function clampFractionDigits(digits: number): number {
  if (!isFiniteNumber(digits)) return DEFAULT_FRACTION_DIGITS;
  return Math.min(Math.max(Math.trunc(digits), 0), MAX_FRACTION_DIGITS);
}

/**
 * Форматирует число для интерфейса: разделитель групп и десятичная запятая по правилам ru-RU.
 * Лишние нули не выводятся. Для NaN/±Infinity возвращается их строковое представление
 * (значение не маскируется).
 */
export function formatNumber(value: number, digits: number = DEFAULT_FRACTION_DIGITS): string {
  if (!isFiniteNumber(value)) return String(value);
  // Устраняем «−0»: отрицательный ноль не должен выглядеть как отрицательное значение.
  const normalized = Object.is(value, -0) ? 0 : value;
  return new Intl.NumberFormat(RU_LOCALE, {
    minimumFractionDigits: 0,
    maximumFractionDigits: clampFractionDigits(digits),
  }).format(normalized);
}

/** Форматирует целое число (без дробной части) по правилам ru-RU. */
export function formatInteger(value: number): string {
  if (!isFiniteNumber(value)) return String(value);
  return new Intl.NumberFormat(RU_LOCALE, {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(value);
}

/**
 * Форматирует долю как процент: `0.5 → «50 %»`. Входное значение — доля (0…1),
 * а не проценты. NaN/±Infinity выводятся как есть.
 */
export function formatPercent(value: number, digits = 1): string {
  if (!isFiniteNumber(value)) return String(value);
  return new Intl.NumberFormat(RU_LOCALE, {
    style: 'percent',
    minimumFractionDigits: 0,
    maximumFractionDigits: clampFractionDigits(digits),
  }).format(value);
}

/**
 * Форматирует число для машинного экспорта (CSV):
 *  - десятичный разделитель — точка;
 *  - без разделителей групп;
 *  - без экспоненциальной записи для значений разумного порядка;
 *  - не более `digits` значащих цифр, хвостовые нули отбрасываются.
 *
 * Примеры: `0.5 → "0.5"`, `0.0000001 → "0.0000001"`, `123.456789012 → "123.45679"`.
 * Для NaN/±Infinity возвращается их строковое представление (данные не подменяются).
 */
export function formatNumberPlain(value: number, digits = 8): string {
  if (!isFiniteNumber(value)) return String(value);
  if (value === 0) return '0';

  const safeDigits = Math.min(Math.max(Math.trunc(isFiniteNumber(digits) ? digits : 8), 1), 17);
  const magnitude = Math.floor(Math.log10(Math.abs(value)));

  // Слишком большие числа toFixed выводит в экспоненциальной форме — оставляем как есть.
  if (magnitude > 100) return String(value);

  // Подбираем число знаков после точки так, чтобы получить `safeDigits` значащих цифр.
  const fractionDigits = Math.min(Math.max(safeDigits - 1 - magnitude, 0), 100);
  const fixed = value.toFixed(fractionDigits);
  return stripTrailingZeros(fixed);
}

function stripTrailingZeros(text: string): string {
  if (!text.includes('.')) return text;
  const trimmed = text.replace(/0+$/, '').replace(/\.$/, '');
  return trimmed === '-0' ? '0' : trimmed;
}

/** Разбирает дату из строки или объекта Date; возвращает null для некорректного значения. */
export function parseDate(value: string | number | Date | null | undefined): Date | null {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  if (typeof value === 'number') {
    const fromNumber = new Date(value);
    return Number.isNaN(fromNumber.getTime()) ? null : fromNumber;
  }
  if (typeof value !== 'string' || value.trim() === '') return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

const DATE_TIME_FORMATTER = new Intl.DateTimeFormat(RU_LOCALE, {
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
});

const DATE_FORMATTER = new Intl.DateTimeFormat(RU_LOCALE, {
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

const TIME_FORMATTER = new Intl.DateTimeFormat(RU_LOCALE, {
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
});

/** Дата и время по правилам ru-RU: «02.01.2024, 03:04:05». Для пустого значения — «—». */
export function formatDateTime(value: string | number | Date | null | undefined): string {
  const date = parseDate(value);
  return date ? DATE_TIME_FORMATTER.format(date) : EMPTY_VALUE;
}

/** Дата по правилам ru-RU: «02.01.2024». Для пустого значения — «—». */
export function formatDate(value: string | number | Date | null | undefined): string {
  const date = parseDate(value);
  return date ? DATE_FORMATTER.format(date) : EMPTY_VALUE;
}

/** Время по правилам ru-RU: «03:04:05». Для пустого значения — «—». */
export function formatTime(value: string | number | Date | null | undefined): string {
  const date = parseDate(value);
  return date ? TIME_FORMATTER.format(date) : EMPTY_VALUE;
}

/**
 * Длительность в миллисекундах: «850 мс», «1,25 с», «2,5 мин».
 * Отрицательные и нечисловые значения выводятся как «—».
 */
export function formatDuration(milliseconds: number): string {
  if (!isFiniteNumber(milliseconds) || milliseconds < 0) return EMPTY_VALUE;
  if (milliseconds < 1000) return `${formatInteger(Math.round(milliseconds))} мс`;
  if (milliseconds < 60_000) return `${formatNumber(milliseconds / 1000, 2)} с`;
  return `${formatNumber(milliseconds / 60_000, 2)} мин`;
}
