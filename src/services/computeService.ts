import type { ComputeStatus, ModelInfo, SimulationRequest, SimulationResult, WorkerInbound, WorkerOutbound } from '@/types';
import type { ComputeService } from './contracts';

/**
 * Реализация ComputeService поверх Web Worker с Pyodide.
 *
 * Особенности:
 *  - воркер создаётся лениво и переиспользуется между расчётами (Pyodide и пакеты
 *    NumPy/SciPy загружаются один раз);
 *  - все операции сериализуются: одновременно выполняется не более одного расчёта;
 *  - `cancel` освобождает воркер (terminate) — Python внутри воркера синхронный,
 *    прервать его извне иначе нельзя; следующий расчёт пересоздаст ядро;
 *  - ошибки ядра и расчёта превращаются в отклонённые промисы и статус `error`.
 */

const IDLE_STATUS: ComputeStatus = {
  stage: 'idle',
  message: 'Вычислительное ядро не инициализировано',
  progress: null,
  error: null,
};

const INIT_TIMEOUT_MS = 300_000;
const DESCRIBE_TIMEOUT_MS = 120_000;
const RUN_TIMEOUT_MS = 180_000;

interface PendingRun {
  readonly resolve: (result: SimulationResult) => void;
  readonly reject: (error: Error) => void;
  readonly timer: ReturnType<typeof setTimeout>;
}

interface Deferred<T> {
  readonly promise: Promise<T>;
  readonly resolve: (value: T) => void;
  readonly reject: (error: Error) => void;
}

function defer<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

class WorkerComputeService implements ComputeService {
  private worker: Worker | null = null;
  private status: ComputeStatus = IDLE_STATUS;
  private readonly listeners = new Set<(status: ComputeStatus) => void>();
  private readonly describeWaiters: Deferred<ModelInfo>[] = [];
  private readonly runs = new Map<string, PendingRun>();
  private initDeferred: Deferred<void> | null = null;
  private disposed = false;

  getStatus(): ComputeStatus {
    return this.status;
  }

  subscribe(listener: (status: ComputeStatus) => void): () => void {
    this.listeners.add(listener);
    listener(this.status);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private publish(status: ComputeStatus): void {
    this.status = status;
    for (const listener of this.listeners) listener(status);
  }

  private ensureWorker(): Worker {
    if (this.worker) return this.worker;
    const worker = new Worker(new URL('../workers/simulation.worker.ts', import.meta.url), {
      type: 'module',
      name: 'simulation-worker',
    });
    worker.addEventListener('message', (event: MessageEvent<WorkerOutbound>) => this.handleMessage(event.data));
    worker.addEventListener('error', (event: ErrorEvent) => {
      this.failAll(new Error(`Ошибка Web Worker: ${event.message || 'неизвестная ошибка'}`));
    });
    this.worker = worker;
    return worker;
  }

  private handleMessage(message: WorkerOutbound): void {
    switch (message.type) {
      case 'status':
        this.publish(message.status);
        if (message.status.stage === 'ready') {
          this.initDeferred?.resolve();
          this.initDeferred = null;
        } else if (message.status.stage === 'error') {
          const error = new Error(message.status.error ?? message.status.message);
          this.initDeferred?.reject(error);
          this.initDeferred = null;
          this.rejectDescribeWaiters(error);
        }
        break;
      case 'model': {
        const waiters = this.describeWaiters.splice(0, this.describeWaiters.length);
        for (const waiter of waiters) waiter.resolve(message.info);
        break;
      }
      case 'result': {
        const pending = this.runs.get(message.requestId);
        if (pending) {
          clearTimeout(pending.timer);
          this.runs.delete(message.requestId);
          pending.resolve(message.result);
        }
        break;
      }
      case 'error': {
        const error = new Error(message.message);
        if (message.requestId) {
          const pending = this.runs.get(message.requestId);
          if (pending) {
            clearTimeout(pending.timer);
            this.runs.delete(message.requestId);
            pending.reject(error);
          }
        }
        this.initDeferred?.reject(error);
        this.initDeferred = null;
        this.rejectDescribeWaiters(error);
        this.publish({ ...this.status, stage: 'error', error: message.message });
        break;
      }
      default:
        break;
    }
  }

  private rejectDescribeWaiters(error: Error): void {
    const waiters = this.describeWaiters.splice(0, this.describeWaiters.length);
    for (const waiter of waiters) waiter.reject(error);
  }

  private failAll(error: Error): void {
    this.initDeferred?.reject(error);
    this.initDeferred = null;
    this.rejectDescribeWaiters(error);
    for (const [requestId, pending] of this.runs) {
      clearTimeout(pending.timer);
      pending.reject(error);
      this.runs.delete(requestId);
    }
    this.publish({ stage: 'error', message: 'Вычислительное ядро недоступно', progress: null, error: error.message });
  }

  async start(): Promise<void> {
    if (this.disposed) throw new Error('Вычислительное ядро освобождено; создайте новый экземпляр.');
    if (this.status.stage === 'ready') return;
    if (this.initDeferred) return this.initDeferred.promise;

    const deferred = defer<void>();
    this.initDeferred = deferred;
    const timer = setTimeout(() => {
      if (this.initDeferred === deferred) {
        this.initDeferred = null;
        deferred.reject(
          new Error('Инициализация вычислительного ядра заняла слишком много времени. Проверьте, что файлы public/pyodide/ доступны.'),
        );
      }
    }, INIT_TIMEOUT_MS);

    try {
      const worker = this.ensureWorker();
      const message: WorkerInbound = { type: 'init' };
      worker.postMessage(message);
      await deferred.promise;
    } finally {
      clearTimeout(timer);
    }
  }

  async describe(): Promise<ModelInfo> {
    await this.start();
    const deferred = defer<ModelInfo>();
    this.describeWaiters.push(deferred);
    const timer = setTimeout(() => {
      const index = this.describeWaiters.indexOf(deferred);
      if (index >= 0) this.describeWaiters.splice(index, 1);
      deferred.reject(new Error('Описание модели не получено за отведённое время.'));
    }, DESCRIBE_TIMEOUT_MS);
    try {
      const worker = this.ensureWorker();
      const message: WorkerInbound = { type: 'describe' };
      worker.postMessage(message);
      return await deferred.promise;
    } finally {
      clearTimeout(timer);
    }
  }

  async simulate(request: SimulationRequest): Promise<SimulationResult> {
    await this.start();
    const worker = this.ensureWorker();

    return new Promise<SimulationResult>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.runs.delete(request.requestId);
        reject(new Error('Расчёт не завершился за отведённое время и был прерван.'));
        this.cancel();
      }, RUN_TIMEOUT_MS);

      this.runs.set(request.requestId, { resolve, reject, timer });
      const message: WorkerInbound = { type: 'run', request };
      worker.postMessage(message);
    });
  }

  cancel(): void {
    const hadWorker = this.worker !== null;
    this.worker?.terminate();
    this.worker = null;
    this.failAll(new Error('Расчёт отменён пользователем.'));
    this.publish({
      stage: hadWorker ? 'starting' : 'idle',
      message: 'Расчёт отменён. Ядро будет перезагружено при следующем запуске.',
      progress: null,
      error: null,
    });
  }

  dispose(): void {
    this.disposed = true;
    try {
      const message: WorkerInbound = { type: 'dispose' };
      this.worker?.postMessage(message);
    } catch {
      /* воркер мог уже завершиться */
    }
    this.worker?.terminate();
    this.worker = null;
    this.runs.clear();
    this.listeners.clear();
  }
}

/**
 * Единственный экземпляр сервиса: ядро загружается один раз и переиспользуется
 * между вкладками и реализациями, что исключает повторную загрузку SciPy.
 */
export const computeService: ComputeService = new WorkerComputeService();
