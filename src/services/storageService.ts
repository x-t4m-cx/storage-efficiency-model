/**
 * Хранилище приложения на IndexedDB (браузерный API, без сервера).
 *
 * Схема (версия 1):
 *  - `implementations` — сохранённые реализации модели, keyPath `id`;
 *  - `runs`            — сохранённые результаты расчётов, keyPath `runId`,
 *                        индекс `implementationId` для выборки по реализации;
 *  - `meta`            — служебные пары key/value (версия схемы, время импорта и т. п.).
 *
 * Принципы:
 *  - соединение открывается один раз и переиспользуется; закрывается при `clearAll`
 *    и при событии `versionchange` (другая вкладка обновила схему);
 *  - в базу попадают только «чистые» данные, пригодные для structured clone
 *    (никаких классов, функций и ссылок на DOM);
 *  - при недоступности IndexedDB пользователь получает понятное сообщение на русском,
 *    а не молчаливый сбой.
 */

import type {
  BackupDocument,
  ImplementationId,
  ImplementationRecord,
  ModelParameters,
  RunRecord,
  SimulationResult,
  UiSettings,
} from '@/types';
import { IMPLEMENTATION_IDS } from '@/types';
import { createDefaultParameters } from '@/constants/modelMetadata';
import { describeError, parseBackupDocument } from '@/utils/guards';
import { BACKUP_FORMAT, BACKUP_VERSION } from '@/utils/guards';
import { settingsService } from './settingsService';
import type { StorageService } from './contracts';

/** Имя базы данных приложения. */
const DB_NAME = 'storage-efficiency-model';

/** Текущая версия схемы IndexedDB. */
const DB_VERSION = 1;

const STORE_IMPLEMENTATIONS = 'implementations';
const STORE_RUNS = 'runs';
const STORE_META = 'meta';

/** Индекс для выборки расчётов по реализации. */
const RUNS_INDEX_IMPLEMENTATION = 'implementationId';

const META_SCHEMA_VERSION = 'schemaVersion';
const META_CREATED_AT = 'createdAt';
const META_LAST_IMPORT_AT = 'lastImportAt';

/** Запись служебного хранилища `meta`. */
interface MetaRecord {
  readonly key: string;
  readonly value: string;
}

/** Открытое соединение (разделяется всеми методами сервиса). */
let databasePromise: Promise<IDBDatabase> | null = null;

// ---------------------------------------------------------------------------
// Доступ к IndexedDB и служебные обёртки
// ---------------------------------------------------------------------------

/** Возвращает фабрику IndexedDB или бросает понятную ошибку, если API недоступен. */
function indexedDbFactory(): IDBFactory {
  const factory = globalThis.indexedDB as IDBFactory | undefined;
  if (!factory) {
    throw new Error(
      'Локальное хранилище (IndexedDB) недоступно в этом браузере. ' +
        'Данные не будут сохраняться между сеансами. Попробуйте обычный (не приватный) режим браузера.',
    );
  }
  return factory;
}

/** Создаёт/обновляет схему базы. Вызывается только внутри `onupgradeneeded`. */
function upgradeSchema(database: IDBDatabase, oldVersion: number): void {
  if (oldVersion < 1) {
    if (!database.objectStoreNames.contains(STORE_IMPLEMENTATIONS)) {
      database.createObjectStore(STORE_IMPLEMENTATIONS, { keyPath: 'id' });
    }
    if (!database.objectStoreNames.contains(STORE_RUNS)) {
      const runs = database.createObjectStore(STORE_RUNS, { keyPath: 'runId' });
      runs.createIndex(RUNS_INDEX_IMPLEMENTATION, 'implementationId', { unique: false });
    }
    if (!database.objectStoreNames.contains(STORE_META)) {
      database.createObjectStore(STORE_META, { keyPath: 'key' });
    }
  }
  // Миграции следующих версий оформляются здесь же: if (oldVersion < 2) { ... }
}

/** Открывает базу (лениво, один раз) и создаёт схему при необходимости. */
function openDatabase(): Promise<IDBDatabase> {
  if (databasePromise) return databasePromise;

  const promise = new Promise<IDBDatabase>((resolve, reject) => {
    let request: IDBOpenDBRequest;
    try {
      request = indexedDbFactory().open(DB_NAME, DB_VERSION);
    } catch (error) {
      reject(
        new Error(`Не удалось открыть локальное хранилище: ${describeError(error)}`),
      );
      return;
    }

    request.onupgradeneeded = (event) => {
      upgradeSchema(request.result, event.oldVersion);
    };

    request.onsuccess = () => {
      const database = request.result;
      // Другая вкладка обновила схему — освобождаем соединение, следующая операция откроет новое.
      database.onversionchange = () => {
        database.close();
        if (databasePromise === promise) databasePromise = null;
      };
      database.onclose = () => {
        if (databasePromise === promise) databasePromise = null;
      };
      resolve(database);
    };

    request.onerror = () => {
      if (databasePromise === promise) databasePromise = null;
      reject(
        new Error(
          `Не удалось открыть локальное хранилище: ${request.error?.message ?? 'неизвестная ошибка IndexedDB'}`,
        ),
      );
    };

    request.onblocked = () => {
      if (databasePromise === promise) databasePromise = null;
      reject(
        new Error(
          'Не удалось открыть локальное хранилище: база данных занята другой вкладкой приложения. ' +
            'Закройте другие вкладки и повторите попытку.',
        ),
      );
    };
  });

  databasePromise = promise;
  promise.catch(() => {
    if (databasePromise === promise) databasePromise = null;
  });
  return promise;
}

/** Закрывает текущее соединение (если оно открыто). */
async function closeDatabase(): Promise<void> {
  const current = databasePromise;
  databasePromise = null;
  if (!current) return;
  try {
    const database = await current;
    database.close();
  } catch {
    // Соединение так и не открылось — закрывать нечего.
  }
}

/** Преобразует запрос IndexedDB в Promise. */
function requestToPromise<T>(request: IDBRequest<T>, operation: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => {
      reject(
        new Error(
          `${operation}: ${request.error?.message ?? 'неизвестная ошибка IndexedDB'}`,
        ),
      );
    };
  });
}

/** Дожидается завершения транзакции (все изменения применены атомарно). */
function transactionDone(transaction: IDBTransaction, operation: string): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => {
      reject(
        new Error(
          `${operation}: ${transaction.error?.message ?? 'неизвестная ошибка IndexedDB'}`,
        ),
      );
    };
    transaction.onabort = () => {
      const reason = transaction.error?.message;
      reject(
        new Error(
          `${operation}: транзакция прервана${reason ? ` (${reason})` : ''}. Изменения не сохранены.`,
        ),
      );
    };
  });
}

/** true, если значение — допустимый идентификатор реализации (1…5). */
function isValidImplementationId(value: number): value is ImplementationId {
  return IMPLEMENTATION_IDS.includes(value as ImplementationId);
}

// ---------------------------------------------------------------------------
// Чистые копии данных (structured clone friendly)
// ---------------------------------------------------------------------------

/** Возвращает «чистую» копию параметров модели без ссылок на объекты интерфейса. */
function plainParameters(parameters: ModelParameters): ModelParameters {
  const auxiliaryCoefficients: Record<string, readonly number[]> = {};
  for (const [key, coefficients] of Object.entries(parameters.auxiliaryCoefficients)) {
    auxiliaryCoefficients[key] = [...coefficients];
  }
  return {
    initialValues: { ...parameters.initialValues },
    recommendedValues: { ...parameters.recommendedValues },
    maxRecommendedValues: { ...parameters.maxRecommendedValues },
    minValues: { ...parameters.minValues },
    maxValues: { ...parameters.maxValues },
    weights: { ...parameters.weights },
    auxiliaryMode: parameters.auxiliaryMode,
    auxiliaryCoefficients,
    disturbances: parameters.disturbances.map((config) => ({
      id: config.id,
      shape: config.shape,
      params: { ...config.params },
    })),
    solver: { ...parameters.solver },
    reportRangeViolations: parameters.reportRangeViolations,
  };
}

/** Значения по умолчанию для отсутствующей реализации. */
function createDefaultImplementation(
  id: ImplementationId,
  updatedAt: string = new Date().toISOString(),
): ImplementationRecord {
  return {
    id,
    name: `Реализация ${id}`,
    parameters: createDefaultParameters(),
    updatedAt,
    lastRunId: null,
  };
}

function plainImplementationRecord(record: ImplementationRecord): ImplementationRecord {
  return {
    id: record.id,
    name: record.name,
    parameters: plainParameters(record.parameters),
    updatedAt: record.updatedAt,
    lastRunId: record.lastRunId,
  };
}

function plainRunRecord(run: RunRecord): RunRecord {
  return {
    runId: run.runId,
    implementationId: run.implementationId,
    savedAt: run.savedAt,
    result: plainResult(run.result),
    parameters: plainParameters(run.parameters),
  };
}

/**
 * Копия результата расчёта. Результат приходит из Web Worker через structured clone,
 * то есть уже является чистыми данными; копируем контейнеры верхнего уровня, чтобы
 * не удерживать ссылки на объект, который может измениться в интерфейсе.
 */
function plainResult(result: SimulationResult): SimulationResult {
  return {
    status: result.status,
    message: result.message,
    time: [...result.time],
    series: { ...result.series },
    disturbances: { ...result.disturbances },
    controlPoints: [...result.controlPoints],
    diagnostics: result.diagnostics ? { ...result.diagnostics } : null,
    meta: result.meta ? { ...result.meta } : null,
  };
}

// ---------------------------------------------------------------------------
// Инициализация и заполнение значениями по умолчанию
// ---------------------------------------------------------------------------

/** Создаёт служебные записи `meta`, если их ещё нет. */
async function ensureMetaRecords(database: IDBDatabase): Promise<void> {
  const transaction = database.transaction(STORE_META, 'readwrite');
  const store = transaction.objectStore(STORE_META);
  const schemaRequest = store.get(META_SCHEMA_VERSION);
  const createdRequest = store.get(META_CREATED_AT);
  schemaRequest.onsuccess = () => {
    if (!schemaRequest.result) store.put({ key: META_SCHEMA_VERSION, value: String(DB_VERSION) });
  };
  createdRequest.onsuccess = () => {
    if (!createdRequest.result) {
      store.put({ key: META_CREATED_AT, value: new Date().toISOString() });
    }
  };
  await transactionDone(transaction, 'Инициализация служебных данных');
}

/** Гарантирует наличие пяти реализаций (недостающие создаются со значениями по умолчанию). */
async function ensureDefaultImplementations(database: IDBDatabase): Promise<void> {
  const transaction = database.transaction(STORE_IMPLEMENTATIONS, 'readwrite');
  const store = transaction.objectStore(STORE_IMPLEMENTATIONS);
  const updatedAt = new Date().toISOString();
  for (const id of IMPLEMENTATION_IDS) {
    const request = store.get(id);
    request.onsuccess = () => {
      if (!request.result) store.put(createDefaultImplementation(id, updatedAt));
    };
  }
  await transactionDone(transaction, 'Инициализация реализаций модели');
}

// ---------------------------------------------------------------------------
// Настройки интерфейса внутри резервной копии
// ---------------------------------------------------------------------------

/** Представляет настройки интерфейса как плоский набор строк (для BackupDocument). */
function settingsToRecord(settings: UiSettings): Record<string, string> {
  return {
    lastRoute: settings.lastRoute,
    chartVariables: JSON.stringify(settings.chartVariables),
    showModelNotice: settings.showModelNotice ? 'true' : 'false',
    activeImplementation: String(settings.activeImplementation),
  };
}

/**
 * Восстанавливает настройки интерфейса из резервной копии.
 * Неизвестные/повреждённые поля игнорируются, значения проверяются по диапазонам.
 */
function restoreSettings(record: Readonly<Record<string, string | undefined>>): void {
  const current = settingsService.load();

  const activeRaw = Number(record.activeImplementation);
  const activeImplementation: ImplementationId = isValidImplementationId(activeRaw)
    ? activeRaw
    : current.activeImplementation;

  let chartVariables: readonly string[] = current.chartVariables;
  if (typeof record.chartVariables === 'string') {
    try {
      const parsed: unknown = JSON.parse(record.chartVariables);
      if (Array.isArray(parsed)) {
        const filtered = parsed.filter((item): item is string => typeof item === 'string');
        if (filtered.length > 0) chartVariables = filtered;
      }
    } catch {
      // Повреждённое поле не должно ломать импорт — оставляем текущее значение.
    }
  }

  const showModelNotice =
    record.showModelNotice === undefined ? current.showModelNotice : record.showModelNotice === 'true';

  const lastRoute =
    typeof record.lastRoute === 'string' && record.lastRoute.trim() !== ''
      ? record.lastRoute
      : current.lastRoute;

  try {
    settingsService.save({ lastRoute, chartVariables, showModelNotice, activeImplementation });
  } catch {
    // LocalStorage может быть недоступен — данные модели при этом уже импортированы.
  }
}

// ---------------------------------------------------------------------------
// Сервис
// ---------------------------------------------------------------------------

/** Проверки входных данных, которые приходят из интерфейса (а не из JSON). */
function assertImplementationRecord(record: ImplementationRecord): void {
  if (!isValidImplementationId(record.id)) {
    throw new Error(`Некорректный идентификатор реализации: ${String(record.id)}.`);
  }
  if (typeof record.name !== 'string') {
    throw new Error('Некорректные данные реализации: не задано название.');
  }
  if (!record.parameters || typeof record.parameters !== 'object') {
    throw new Error('Некорректные данные реализации: отсутствуют параметры модели.');
  }
}

function assertRunRecord(run: RunRecord): void {
  if (typeof run.runId !== 'string' || run.runId.trim() === '') {
    throw new Error('Некорректные данные расчёта: не задан идентификатор runId.');
  }
  if (!isValidImplementationId(run.implementationId)) {
    throw new Error(`Некорректный идентификатор реализации: ${String(run.implementationId)}.`);
  }
  if (!run.result || typeof run.result !== 'object') {
    throw new Error('Некорректные данные расчёта: отсутствует результат.');
  }
  if (!run.parameters || typeof run.parameters !== 'object') {
    throw new Error('Некорректные данные расчёта: отсутствуют параметры модели.');
  }
}

/** Запись резервной копии в базу одной транзакцией (атомарно). */
async function writeBackup(database: IDBDatabase, document: BackupDocument): Promise<void> {
  const transaction = database.transaction(
    [STORE_IMPLEMENTATIONS, STORE_RUNS, STORE_META],
    'readwrite',
  );
  const implementationsStore = transaction.objectStore(STORE_IMPLEMENTATIONS);
  const runsStore = transaction.objectStore(STORE_RUNS);
  const metaStore = transaction.objectStore(STORE_META);

  implementationsStore.clear();
  runsStore.clear();

  const updatedAt = new Date().toISOString();
  const restoredIds = new Set<ImplementationId>();
  for (const record of document.implementations) {
    implementationsStore.put(plainImplementationRecord(record));
    restoredIds.add(record.id);
  }
  // Приложение всегда работает с пятью реализациями — недостающие восстанавливаем по умолчанию.
  for (const id of IMPLEMENTATION_IDS) {
    if (!restoredIds.has(id)) {
      implementationsStore.put(createDefaultImplementation(id, updatedAt));
    }
  }
  for (const run of document.runs) runsStore.put(plainRunRecord(run));

  metaStore.put({ key: META_SCHEMA_VERSION, value: String(DB_VERSION) });
  metaStore.put({ key: META_LAST_IMPORT_AT, value: updatedAt });

  await transactionDone(transaction, 'Импорт резервной копии');
}

/** Чтение всех реализаций (отсортировано по id). */
async function readImplementations(): Promise<ImplementationRecord[]> {
  const database = await openDatabase();
  const transaction = database.transaction(STORE_IMPLEMENTATIONS, 'readonly');
  const store = transaction.objectStore(STORE_IMPLEMENTATIONS);
  const records = await requestToPromise<ImplementationRecord[]>(
    store.getAll(),
    'Чтение списка реализаций',
  );
  await transactionDone(transaction, 'Чтение списка реализаций');
  return records.slice().sort((left, right) => left.id - right.id);
}

/** Чтение одной реализации или понятная ошибка, если её нет. */
async function readImplementation(id: ImplementationId): Promise<ImplementationRecord> {
  if (!isValidImplementationId(id)) {
    throw new Error(`Некорректный идентификатор реализации: ${String(id)}.`);
  }
  const database = await openDatabase();
  const transaction = database.transaction(STORE_IMPLEMENTATIONS, 'readonly');
  const store = transaction.objectStore(STORE_IMPLEMENTATIONS);
  const record = await requestToPromise<ImplementationRecord | undefined>(
    store.get(id),
    'Чтение реализации',
  );
  await transactionDone(transaction, 'Чтение реализации');
  if (!record) {
    throw new Error(
      `Реализация ${id} не найдена в локальном хранилище. Обновите страницу, чтобы восстановить значения по умолчанию.`,
    );
  }
  return record;
}

/** Чтение расчётов (при необходимости — только по одной реализации). */
async function readRuns(implementationId?: ImplementationId): Promise<RunRecord[]> {
  if (implementationId !== undefined && !isValidImplementationId(implementationId)) {
    throw new Error(`Некорректный идентификатор реализации: ${String(implementationId)}.`);
  }
  const database = await openDatabase();
  const transaction = database.transaction(STORE_RUNS, 'readonly');
  const store = transaction.objectStore(STORE_RUNS);
  const request =
    implementationId === undefined
      ? store.getAll()
      : store.index(RUNS_INDEX_IMPLEMENTATION).getAll(implementationId);
  const runs = await requestToPromise<RunRecord[]>(request, 'Чтение списка расчётов');
  await transactionDone(transaction, 'Чтение списка расчётов');
  // Сначала самые свежие сохранения.
  return runs
    .slice()
    .sort(
      (left, right) =>
        right.savedAt.localeCompare(left.savedAt) || right.runId.localeCompare(left.runId),
    );
}

export const storageService: StorageService = {
  /**
   * Идемпотентная инициализация: открывает базу, создаёт схему и заполняет
   * отсутствующие реализации значениями по умолчанию.
   */
  async init(): Promise<void> {
    const database = await openDatabase();
    await ensureMetaRecords(database);
    await ensureDefaultImplementations(database);
  },

  async listImplementations(): Promise<ImplementationRecord[]> {
    return readImplementations();
  },

  async getImplementation(id: ImplementationId): Promise<ImplementationRecord> {
    return readImplementation(id);
  },

  async saveImplementation(record: ImplementationRecord): Promise<void> {
    assertImplementationRecord(record);
    const database = await openDatabase();
    const transaction = database.transaction(STORE_IMPLEMENTATIONS, 'readwrite');
    transaction.objectStore(STORE_IMPLEMENTATIONS).put(plainImplementationRecord(record));
    await transactionDone(transaction, 'Сохранение реализации');
  },

  /**
   * Сброс реализации к значениям по умолчанию (`createDefaultParameters`).
   * Название и ссылка на последний сохранённый расчёт сохраняются.
   */
  async resetImplementation(id: ImplementationId): Promise<ImplementationRecord> {
    const current = await readImplementation(id);
    const updatedAt = new Date().toISOString();
    const reset: ImplementationRecord = {
      id,
      name: current.name,
      parameters: createDefaultParameters(),
      updatedAt,
      lastRunId: current.lastRunId,
    };
    const database = await openDatabase();
    const transaction = database.transaction(STORE_IMPLEMENTATIONS, 'readwrite');
    transaction.objectStore(STORE_IMPLEMENTATIONS).put(plainImplementationRecord(reset));
    await transactionDone(transaction, 'Сброс параметров реализации');
    return reset;
  },

  async listRuns(implementationId?: ImplementationId): Promise<RunRecord[]> {
    return readRuns(implementationId);
  },

  async getRun(runId: string): Promise<RunRecord | null> {
    if (typeof runId !== 'string' || runId.trim() === '') {
      throw new Error('Некорректный идентификатор расчёта: пустое значение.');
    }
    const database = await openDatabase();
    const transaction = database.transaction(STORE_RUNS, 'readonly');
    const store = transaction.objectStore(STORE_RUNS);
    const run = await requestToPromise<RunRecord | undefined>(store.get(runId), 'Чтение расчёта');
    await transactionDone(transaction, 'Чтение расчёта');
    return run ?? null;
  },

  async saveRun(run: RunRecord): Promise<void> {
    assertRunRecord(run);
    const database = await openDatabase();
    const transaction = database.transaction(STORE_RUNS, 'readwrite');
    transaction.objectStore(STORE_RUNS).put(plainRunRecord(run));
    await transactionDone(transaction, 'Сохранение расчёта');
  },

  /**
   * Удаляет расчёт и, если он был последним для реализации, очищает ссылку `lastRunId`,
   * чтобы в интерфейсе не оставалась ссылка на несуществующий результат.
   */
  async deleteRun(runId: string): Promise<void> {
    if (typeof runId !== 'string' || runId.trim() === '') {
      throw new Error('Некорректный идентификатор расчёта: пустое значение.');
    }
    const database = await openDatabase();
    const transaction = database.transaction(
      [STORE_RUNS, STORE_IMPLEMENTATIONS],
      'readwrite',
    );
    transaction.objectStore(STORE_RUNS).delete(runId);
    const implementationsStore = transaction.objectStore(STORE_IMPLEMENTATIONS);
    const allRequest = implementationsStore.getAll();
    allRequest.onsuccess = () => {
      const records = allRequest.result as ImplementationRecord[];
      for (const record of records) {
        if (record.lastRunId === runId) {
          implementationsStore.put({ ...record, lastRunId: null });
        }
      }
    };
    await transactionDone(transaction, 'Удаление расчёта');
  },

  /**
   * Полная очистка: закрывает соединение, удаляет базу целиком и сбрасывает
   * сохранённые настройки интерфейса. Следующий вызов `init` создаст схему заново.
   */
  async clearAll(): Promise<void> {
    await closeDatabase();
    const factory = indexedDbFactory();
    await new Promise<void>((resolve, reject) => {
      let request: IDBOpenDBRequest;
      try {
        request = factory.deleteDatabase(DB_NAME);
      } catch (error) {
        reject(new Error(`Не удалось очистить локальное хранилище: ${describeError(error)}`));
        return;
      }
      request.onsuccess = () => resolve();
      request.onerror = () => {
        reject(
          new Error(
            `Не удалось очистить локальное хранилище: ${request.error?.message ?? 'неизвестная ошибка IndexedDB'}`,
          ),
        );
      };
      request.onblocked = () => {
        reject(
          new Error(
            'Не удалось очистить локальное хранилище: база данных используется другой вкладкой приложения. ' +
              'Закройте другие вкладки и повторите попытку.',
          ),
        );
      };
    });
    settingsService.reset();
  },

  async exportBackup(): Promise<BackupDocument> {
    const implementations = await readImplementations();
    const runs = await readRuns();
    return {
      format: BACKUP_FORMAT,
      version: BACKUP_VERSION,
      exportedAt: new Date().toISOString(),
      implementations,
      runs,
      settings: settingsToRecord(settingsService.load()),
    };
  },

  /**
   * Импорт резервной копии. Структура проверяется до записи (понятные ошибки),
   * данные модели пишутся одной транзакцией, настройки восстанавливаются после неё.
   */
  async importBackup(document: BackupDocument): Promise<void> {
    const validated = parseBackupDocument(document);
    if (validated.version > BACKUP_VERSION) {
      throw new Error(
        `Резервная копия создана более новой версией приложения (версия ${validated.version}). ` +
          `Поддерживается версия не выше ${BACKUP_VERSION}.`,
      );
    }
    const database = await openDatabase();
    await writeBackup(database, validated);
    restoreSettings(validated.settings);
  },
};
