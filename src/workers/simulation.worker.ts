import type {
  ComputeStatus,
  ModelInfo,
  SimulationRequest,
  SimulationResult,
  WorkerInbound,
  WorkerOutbound,
} from '@/types';

/**
 * Web Worker вычислительного ядра: Pyodide + NumPy + SciPy полностью локально.
 *
 * Принципы:
 *  - React не содержит математики: Python-исходники подключаются из каталога `python/`
 *    корня проекта как текст (`?raw`) и записываются в виртуальную ФС Pyodide;
 *  - все файлы ядра и пакетов берутся из `${BASE_URL}pyodide/` (публикуется вместе с сайтом,
 *    учитывает base GitHub Pages), никаких обращений к CDN во время работы приложения;
 *  - параметры передаются в Python одной JSON-строкой за один вызов `simulate(request_json)`,
 *    результат возвращается одной JSON-строкой (см. контракт с python-core);
 *  - ядро загружается один раз и переиспользуется между расчётами; отмена расчёта выполняется
 *    основной веткой (terminate воркера в computeService), т.к. Python внутри воркера синхронный.
 */

// --- Типы Pyodide (берём только используемую часть API) -----------------------

interface PyodideFS {
  mkdirTree(path: string): void;
  writeFile(path: string, data: string, options?: { encoding?: string }): void;
}

interface PyodideModule {
  readonly version: string;
  readonly FS: PyodideFS;
  readonly globals: {
    get(name: string): unknown;
    set(name: string, value: unknown): void;
  };
  runPython(code: string): unknown;
  loadPackage(
    packages: string | readonly string[],
    options?: {
      messageCallback?: (message: string) => void;
      errorCallback?: (message: string) => void;
    },
  ): Promise<void>;
}

type PyodideLoader = (options: {
  indexURL: string;
  stdout?: (text: string) => void;
  stderr?: (text: string) => void;
}) => Promise<PyodideModule>;

/** Вызываемый Python-объект (в нашем случае — функция, возвращающая JSON-строку). */
interface PythonCallable {
  (argument: string): unknown;
  destroy?: () => void;
}

/** Минимальный интерфейс worker-глобали: в tsconfig подключён lib DOM, а не webworker. */
interface WorkerScope {
  location: { href: string };
  postMessage(message: WorkerOutbound): void;
  close(): void;
  onmessage: ((event: MessageEvent<WorkerInbound>) => void) | null;
}

// --- Константы ---------------------------------------------------------------

const workerScope = self as unknown as WorkerScope;

/** Базовый путь приложения с учётом GitHub Pages (`/`, `/repo/`, …). */
const BASE_URL = import.meta.env.BASE_URL;
/** IndexURL Pyodide: локальная папка рядом с приложением, без абсолютного «/pyodide/». */
const PYODIDE_INDEX_URL = `${BASE_URL}pyodide/`;
/** Куда монтируются Python-исходники в виртуальной ФС Pyodide. */
const PYTHON_MOUNT_ROOT = '/app/python';
/** Префикс, под которым Vite раскрывает `import.meta.glob('../../python/**' + '/**')`. */
const PYTHON_DIR_MARKER = '/python/';

/** Версии пакетов зафиксированы ТЗ и pyodide-lock.json; при расхождении — понятная ошибка. */
const EXPECTED_PACKAGE_VERSIONS: Readonly<Record<string, string>> = {
  numpy: '2.0.2',
  scipy: '1.14.1',
};

/**
 * Возможные точки входа Python-ядра. Основной контракт — `services.simulation_service`;
 * остальные варианты поддерживаются как страховка от расхождения структуры каталогов.
 */
const ENTRY_MODULE_CANDIDATES = ['services.simulation_service', 'simulation_service', 'model.simulation_service'];

/**
 * Python-исходники встраиваются в сборку как строки. `eager: true` + `?raw` означают,
 * что Vite/Build-time читает файлы, а во время работы приложения сеть не нужна.
 * Если на момент сборки каталога `python/` нет, glob вернёт пустой объект, а воркер
 * сообщит понятную ошибку (см. installPythonModel).
 */
const PYTHON_SOURCES = import.meta.glob(['../../python/**/*.py', '!../../python/tests/**'], {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

// --- Состояние воркера --------------------------------------------------------

const IDLE_STATUS: ComputeStatus = {
  stage: 'idle',
  message: 'Вычислительное ядро не инициализировано',
  progress: null,
  error: null,
};

let status: ComputeStatus = IDLE_STATUS;
let pyodide: PyodideModule | null = null;
let initializationPromise: Promise<void> | null = null;
let simulateFunction: PythonCallable | null = null;
let describeFunction: PythonCallable | null = null;
let packageVersions: { python: string; numpy: string; scipy: string } | null = null;
let runningRequestId: string | null = null;

// --- Инфраструктура сообщений ------------------------------------------------

function send(message: WorkerOutbound): void {
  workerScope.postMessage(message);
}

function publishStatus(next: ComputeStatus): void {
  status = next;
  send({ type: 'status', status: next });
}

function publishError(requestId: string | null, message: string, details: string | null): void {
  send({ type: 'error', requestId, message, details });
}

function formatMegabytes(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(1).replace('.', ',')} МБ`;
}

function truncate(text: string, limit = 600): string {
  return text.length <= limit ? text : `${text.slice(0, limit)}…`;
}

// --- Обработка ошибок Python --------------------------------------------------

interface HumanError {
  readonly message: string;
  readonly details: string | null;
}

/** Превращает Python traceback / JS-ошибку в понятное пользователю сообщение. */
function describeError(error: unknown): HumanError {
  if (!(error instanceof Error)) {
    const text = String(error);
    return { message: text, details: null };
  }

  const details = error.message || error.name;
  const lines = details
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  const lastLine = lines.length > 0 ? (lines[lines.length - 1] as string) : details;

  if (error.name === 'PythonError' || /^[A-Za-z_][\w.]*(Error|Exception|Warning):/.test(lastLine)) {
    return { message: translatePythonException(lastLine), details };
  }
  return { message: translateRuntimeError(details), details };
}

function translatePythonException(lastLine: string): string {
  const moduleMatch = /ModuleNotFoundError: No module named '([^']+)'/.exec(lastLine);
  if (moduleMatch) {
    return `Не найден Python-модуль «${moduleMatch[1]}». Проверьте, что все файлы python/ встроены в сборку.`;
  }
  if (/MemoryError/.test(lastLine)) {
    return 'Python-ядру не хватило памяти. Уменьшите число точек вывода или упростите параметры расчёта.';
  }
  if (/ImportError|AttributeError/.test(lastLine)) {
    return `${lastLine}. Похоже, контракт вычислительной модели изменился — это ошибка сборки, а не пользовательских параметров.`;
  }
  return lastLine;
}

function translateRuntimeError(text: string): string {
  if (/Failed to fetch dynamically imported module|Failed to fetch|error loading dynamically imported module/i.test(text)) {
    return (
      `Не удалось загрузить локальные файлы Pyodide из «${PYODIDE_INDEX_URL}». ` +
      'Выполните `pnpm prepare:pyodide`, пересоберите приложение и проверьте, что каталог public/pyodide/ публикуется вместе с сайтом.'
    );
  }
  return text;
}

// --- Загрузка ядра и пакетов --------------------------------------------------

async function loadPyodideCore(): Promise<PyodideModule> {
  const loaderUrl = `${PYODIDE_INDEX_URL}pyodide.mjs`;
  let loadedModule: { loadPyodide?: PyodideLoader } | null = null;
  try {
    loadedModule = (await import(/* @vite-ignore */ loaderUrl)) as { loadPyodide?: PyodideLoader };
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(`Не удалось загрузить "${loaderUrl}": ${reason}`);
  }
  const loadPyodide = loadedModule?.loadPyodide;
  if (typeof loadPyodide !== 'function') {
    throw new Error(`Файл "${loaderUrl}" не экспортирует loadPyodide(). Проверьте содержимое public/pyodide/.`);
  }

  return loadPyodide({
    indexURL: PYODIDE_INDEX_URL,
    stdout: (text) => console.debug('[python]', text),
    stderr: (text) => console.warn('[python]', text),
  });
}

/** Подсказка о размере пакетов из manifest.json (не критична, ошибки игнорируются). */
async function readPackageSizeHint(): Promise<string> {
  try {
    const response = await fetch(`${PYODIDE_INDEX_URL}manifest.json`, { cache: 'no-cache' });
    if (!response.ok) return '';
    const manifest = (await response.json()) as {
      packages?: { name?: string; bytes?: number }[];
    };
    const wanted = ['numpy', 'scipy', 'openblas'];
    const bytes = (manifest.packages ?? [])
      .filter((item) => typeof item.name === 'string' && wanted.includes(item.name) && typeof item.bytes === 'number')
      .reduce((sum, item) => sum + (item.bytes ?? 0), 0);
    return bytes > 0 ? `, ${formatMegabytes(bytes)}` : '';
  } catch {
    return '';
  }
}

async function loadPackages(api: PyodideModule): Promise<void> {
  const sizeHint = await readPackageSizeHint();
  publishStatus({
    stage: 'loading-packages',
    message: `Загрузка локальных пакетов NumPy и SciPy${sizeHint} (выполняется один раз)…`,
    progress: 0.4,
    error: null,
  });

  await api.loadPackage(['numpy', 'scipy'], {
    messageCallback: (message) => {
      const known = /Loading|Loaded/i.test(message);
      if (!known) return;
      const loaded = /Loaded/i.test(message);
      publishStatus({
        stage: 'loading-packages',
        message: loaded ? 'Пакеты NumPy и SciPy загружены из локальной папки' : 'Загрузка пакетов NumPy и SciPy…',
        progress: loaded ? 0.8 : 0.6,
        error: null,
      });
    },
    errorCallback: (message) => {
      // Pyodide сообщает о сбое пакета текстом; подробности попадут в traceback/исключение.
      console.error('[pyodide/loadPackage]', message);
    },
  });

  publishStatus({
    stage: 'loading-packages',
    message: 'Пакеты NumPy и SciPy загружены',
    progress: 0.82,
    error: null,
  });
}

// --- Установка Python-модели --------------------------------------------------

/** Относительный путь внутри `python/` из ключа glob ('../../python/model/x.py'). */
function pythonRelativePath(globKey: string): string | null {
  const normalized = globKey.replace(/\\/g, '/');
  const markerIndex = normalized.lastIndexOf(PYTHON_DIR_MARKER);
  if (markerIndex !== -1) {
    return normalized.slice(markerIndex + PYTHON_DIR_MARKER.length);
  }
  // Страховка: ключ может быть уже относительным от корня проекта.
  if (normalized.startsWith('python/')) return normalized.slice('python/'.length);
  return null;
}

/** Python-код первичной загрузки модели: путь импорта + поиск точки входа. */
const PYTHON_BOOTSTRAP = String.raw`
import importlib
import sys

_python_root = ${JSON.stringify(PYTHON_MOUNT_ROOT)}
if _python_root not in sys.path:
    sys.path.insert(0, _python_root)

_candidates = ${JSON.stringify(ENTRY_MODULE_CANDIDATES)}
_errors = {}
_entry = None
for _candidate in _candidates:
    try:
        _module = importlib.import_module(_candidate)
    except ModuleNotFoundError as _exc:
        _errors[_candidate] = f"ModuleNotFoundError: {_exc}"
        continue
    if hasattr(_module, "simulate") and hasattr(_module, "describe_model"):
        globals()["simulate"] = _module.simulate
        globals()["describe_model"] = _module.describe_model
        _entry = _candidate
        break
    _errors[_candidate] = "в модуле нет функций simulate()/describe_model()"

if _entry is None:
    _details = "; ".join(f"{name}: {reason}" for name, reason in _errors.items())
    raise ImportError(
        "Не найден модуль вычислительной модели. Проверены точки входа: "
        + ", ".join(_candidates)
        + ". Подробности: "
        + _details
    )

_entry
`;

const PYTHON_VERSION_PROBE = String.raw`
import json
import sys
import numpy
import scipy

json.dumps({
    "python": ".".join(str(part) for part in sys.version_info[:3]),
    "numpy": numpy.__version__,
    "scipy": scipy.__version__,
})
`;

async function installPythonModel(api: PyodideModule): Promise<void> {
  const entries = Object.entries(PYTHON_SOURCES);
  if (entries.length === 0) {
    throw new Error(
      'Python-исходники не найдены в сборке (каталог python/ пуст или отсутствовал при сборке). ' +
        'React-часть не содержит математики: добавьте python/model/*.py и python/services/simulation_service.py, затем пересоберите приложение.',
    );
  }

  const fs = api.FS;
  fs.mkdirTree(PYTHON_MOUNT_ROOT);
  let written = 0;
  for (const [globKey, source] of entries) {
    const relativePath = pythonRelativePath(globKey);
    if (!relativePath || typeof source !== 'string') continue;
    const targetPath = `${PYTHON_MOUNT_ROOT}/${relativePath}`;
    const directoryEnd = targetPath.lastIndexOf('/');
    if (directoryEnd > PYTHON_MOUNT_ROOT.length) {
      fs.mkdirTree(targetPath.slice(0, directoryEnd));
    }
    fs.writeFile(targetPath, source, { encoding: 'utf8' });
    written += 1;
  }

  if (written === 0) {
    throw new Error('Не удалось подготовить Python-исходники: glob вернул файлы, но ни один путь не распознан.');
  }

  const entryModule = api.runPython(PYTHON_BOOTSTRAP);
  if (typeof entryModule !== 'string' || entryModule.length === 0) {
    throw new Error('Python-ядро не сообщило точку входа модели (ожидалась строка с именем модуля).');
  }
  console.info(`[Pyodide] Python-модель установлена: ${entryModule}, файлов: ${written}.`);

  const versionJson = api.runPython(PYTHON_VERSION_PROBE);
  if (typeof versionJson !== 'string') {
    throw new Error('Не удалось определить версии Python/NumPy/SciPy.');
  }
  const parsed = JSON.parse(versionJson) as { python?: unknown; numpy?: unknown; scipy?: unknown };
  packageVersions = {
    python: String(parsed.python ?? '?'),
    numpy: String(parsed.numpy ?? '?'),
    scipy: String(parsed.scipy ?? '?'),
  };

  for (const [name, expected] of Object.entries(EXPECTED_PACKAGE_VERSIONS)) {
    const actual = packageVersions[name as 'numpy' | 'scipy'];
    if (actual !== expected) {
      throw new Error(
        `Версия ${name} в Pyodide — ${actual}, а ТЗ фиксирует ${expected}. ` +
          'Пакеты Python переопределять нельзя: проверьте public/pyodide/ и node_modules/pyodide/pyodide-lock.json.',
      );
    }
  }
}

// --- Инициализация ------------------------------------------------------------

async function initialize(): Promise<void> {
  if (status.stage === 'ready' && pyodide && simulateFunction && describeFunction) {
    // Идемпотентно: повторные init/run не перезагружают ядро.
    publishStatus(status);
    return;
  }

  try {
    if (!pyodide) {
      publishStatus({
        stage: 'loading-pyodide',
        message: 'Загрузка локального ядра Pyodide (WebAssembly)…',
        progress: 0.05,
        error: null,
      });
      pyodide = await loadPyodideCore();
      publishStatus({
        stage: 'loading-pyodide',
        message: 'Ядро Pyodide загружено',
        progress: 0.3,
        error: null,
      });
    }

    await loadPackages(pyodide);

    publishStatus({
      stage: 'installing-model',
      message: 'Установка Python-модели в виртуальную файловую систему…',
      progress: 0.85,
      error: null,
    });
    await installPythonModel(pyodide);

    const simulate = pyodide.globals.get('simulate');
    const describe = pyodide.globals.get('describe_model');
    if (typeof simulate !== 'function' || typeof describe !== 'function') {
      throw new Error('Python-модель не предоставила функции simulate()/describe_model().');
    }
    simulateFunction = simulate as PythonCallable;
    describeFunction = describe as PythonCallable;

    const versions = packageVersions ?? { python: '?', numpy: '?', scipy: '?' };
    publishStatus({
      stage: 'ready',
      message: `Вычислительное ядро готово: Python ${versions.python}, NumPy ${versions.numpy}, SciPy ${versions.scipy}`,
      progress: 1,
      error: null,
    });
  } catch (error) {
    const human = describeError(error);
    publishStatus({
      stage: 'error',
      message: 'Не удалось инициализировать вычислительное ядро',
      progress: null,
      error: human.message,
    });
    throw error;
  }
}

function ensureInitialized(): Promise<void> {
  if (status.stage === 'ready' && pyodide && simulateFunction && describeFunction) {
    return Promise.resolve();
  }
  if (!initializationPromise) {
    initializationPromise = initialize().catch((error: unknown) => {
      // Следующий start должен иметь возможность повторить инициализацию.
      initializationPromise = null;
      throw error;
    });
    // Не допускаем unhandled rejection, если оператор ещё не подписался.
    initializationPromise.catch(() => undefined);
  }
  return initializationPromise;
}

// --- Операции ----------------------------------------------------------------

function parseJsonObject(raw: unknown, operation: string): Record<string, unknown> {
  if (typeof raw !== 'string') {
    throw new Error(
      `Функция Python ${operation}() вернула ${typeof raw} вместо JSON-строки. Проверьте контракт python/services/simulation_service.py.`,
    );
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(`Функция Python ${operation}() вернула некорректный JSON: ${reason}. Начало ответа: ${truncate(raw)}`);
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error(`Функция Python ${operation}() вернула JSON, который не является объектом.`);
  }
  return parsed as Record<string, unknown>;
}

function parseModelInfo(raw: unknown): ModelInfo {
  const parsed = parseJsonObject(raw, 'describe_model');
  if (typeof parsed.modelVersion !== 'string') {
    throw new Error('Описание модели не содержит строкового поля modelVersion.');
  }
  if (!Array.isArray(parsed.variables) || !Array.isArray(parsed.equations)) {
    throw new Error('Описание модели не содержит массивов variables/equations.');
  }
  return parsed as unknown as ModelInfo;
}

function parseSimulationResult(raw: unknown, requestId: string): SimulationResult {
  const parsed = parseJsonObject(raw, 'simulate');
  if (parsed.status !== 'ok' && parsed.status !== 'error') {
    throw new Error(`Результат расчёта имеет неизвестный status (${String(parsed.status)}), ожидалось "ok"/"error".`);
  }
  if (typeof parsed.message !== 'string') {
    throw new Error('Результат расчёта не содержит строкового поля message.');
  }
  if (!Array.isArray(parsed.time) || typeof parsed.series !== 'object' || parsed.series === null) {
    // Для status='error' допустим минимальный ответ без временного ряда.
    if (parsed.status === 'ok') {
      throw new Error('Результат расчёта не соответствует контракту SimulationResult (time/series).');
    }
    return parsed as unknown as SimulationResult;
  }
  if (!Array.isArray(parsed.controlPoints) || typeof parsed.disturbances !== 'object' || parsed.disturbances === null) {
    console.warn(`[Pyodide] Результат ${requestId}: отсутствуют controlPoints/disturbances — интерфейс получит неполные данные.`);
  }
  return parsed as unknown as SimulationResult;
}

async function handleDescribe(): Promise<void> {
  try {
    await ensureInitialized();
    const describe = describeFunction;
    if (!describe) throw new Error('Функция describe_model() недоступна: ядро не инициализировано.');
    send({ type: 'model', info: parseModelInfo(describe('')) });
  } catch (error) {
    const human = describeError(error);
    publishError(null, human.message, human.details);
  }
}

async function handleRun(request: SimulationRequest): Promise<void> {
  const requestId = request?.requestId ?? null;
  if (runningRequestId !== null) {
    publishError(requestId, 'Уже выполняется другой расчёт. Дождитесь завершения или отмените его.', null);
    return;
  }

  runningRequestId = requestId;
  try {
    await ensureInitialized();
    const simulate = simulateFunction;
    if (!simulate) throw new Error('Функция simulate() недоступна: ядро не инициализировано.');

    // Один вызов Python на весь расчёт: параметры передаются одной JSON-строкой.
    const result = parseSimulationResult(simulate(JSON.stringify(request)), requestId ?? 'unknown');
    send({ type: 'result', requestId: requestId ?? 'unknown', result });
  } catch (error) {
    const human = describeError(error);
    publishError(requestId, human.message, human.details);
  } finally {
    runningRequestId = null;
  }
}

function handleCancel(): void {
  // Python внутри воркера синхронный: сообщение 'cancel' не может быть обработано,
  // пока выполняется simulate(). Основная отмена — terminate воркера в computeService.
  // Здесь отвечаем только для случая, когда расчёт ещё не начал выполняться.
  console.info('[Pyodide] Получена команда cancel; прерывание выполняет основной поток через terminate.');
}

function handleDispose(): void {
  simulateFunction?.destroy?.();
  describeFunction?.destroy?.();
  simulateFunction = null;
  describeFunction = null;
  pyodide = null;
  initializationPromise = null;
  packageVersions = null;
  runningRequestId = null;
  status = IDLE_STATUS;
  send({ type: 'status', status: IDLE_STATUS });
  workerScope.close();
}

// --- Маршрутизация сообщений --------------------------------------------------

workerScope.onmessage = (event: MessageEvent<WorkerInbound>): void => {
  const message = event.data;
  switch (message.type) {
    case 'init':
      void ensureInitialized().catch(() => undefined);
      break;
    case 'describe':
      void handleDescribe();
      break;
    case 'run':
      void handleRun(message.request);
      break;
    case 'cancel':
      handleCancel();
      break;
    case 'dispose':
      handleDispose();
      break;
    default: {
      const exhaustive: never = message;
      console.warn('[Pyodide] Неизвестная команда протокола:', exhaustive);
    }
  }
};
