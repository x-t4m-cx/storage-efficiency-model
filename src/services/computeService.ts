import type { ComputeStatus, ModelInfo, SimulationRequest, SimulationResult } from '@/types';
import type { ComputeService } from './contracts';

/**
 * ВРЕМЕННАЯ ЗАГЛУШКА. Реализация через Web Worker + Pyodide создаётся отдельным
 * исполнителем (см. контракт ComputeService в ./contracts.ts). Файл должен быть заменён.
 */
export const computeService: ComputeService = {
  async start() {
    throw new Error('computeService.start: реализация ещё не подключена');
  },
  async describe(): Promise<ModelInfo> {
    throw new Error('computeService.describe: реализация ещё не подключена');
  },
  async simulate(_request: SimulationRequest): Promise<SimulationResult> {
    throw new Error('computeService.simulate: реализация ещё не подключена');
  },
  cancel() {
    /* заглушка */
  },
  getStatus(): ComputeStatus {
    return { stage: 'idle', message: 'Вычислительное ядро не подключено', progress: null, error: null };
  },
  subscribe(_listener: (status: ComputeStatus) => void): () => void {
    return () => undefined;
  },
  dispose() {
    /* заглушка */
  },
};
