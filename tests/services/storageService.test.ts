import { beforeEach, describe, expect, it } from 'vitest';
import { storageService } from '@/services/storageService';
import { createDefaultParameters } from '@/constants/modelMetadata';
import { createSimulationResult } from '../fixtures/simulationResult';

beforeEach(async () => {
  await storageService.init();
  await storageService.clearAll();
  await storageService.init();
});

describe('storageService (IndexedDB)', () => {
  it('создаёт пять реализаций при инициализации', async () => {
    const implementations = await storageService.listImplementations();
    expect(implementations).toHaveLength(5);
    expect(implementations.map((item) => item.id).sort()).toEqual([1, 2, 3, 4, 5]);
  });

  it('сохраняет изменённые параметры реализации', async () => {
    const record = await storageService.getImplementation(2);
    const parameters = {
      ...createDefaultParameters(),
      initialValues: { ...createDefaultParameters().initialValues, X1: 0.123 },
    };
    await storageService.saveImplementation({ ...record, parameters });

    const restored = await storageService.getImplementation(2);
    expect(restored.parameters.initialValues.X1).toBeCloseTo(0.123, 10);
    // Другая реализация не изменилась.
    const other = await storageService.getImplementation(3);
    expect(other.parameters.initialValues.X1).not.toBeCloseTo(0.123, 10);
  });

  it('сбрасывает реализацию к значениям по умолчанию', async () => {
    const record = await storageService.getImplementation(4);
    const parameters = { ...createDefaultParameters(), initialValues: { ...createDefaultParameters().initialValues, X5: 0.9 } };
    await storageService.saveImplementation({ ...record, parameters });
    const reset = await storageService.resetImplementation(4);
    expect(reset.parameters.initialValues.X5).toBeCloseTo(0.5, 10);
  });

  it('сохраняет, читает и удаляет результаты расчёта', async () => {
    const result = createSimulationResult();
    const run = {
      runId: 'run-1',
      implementationId: 1 as const,
      savedAt: new Date().toISOString(),
      result,
      parameters: createDefaultParameters(),
    };
    await storageService.saveRun(run);

    const stored = await storageService.getRun('run-1');
    expect(stored?.runId).toBe('run-1');
    expect(stored?.result.time).toHaveLength(result.time.length);

    const all = await storageService.listRuns();
    expect(all).toHaveLength(1);

    await storageService.deleteRun('run-1');
    expect(await storageService.getRun('run-1')).toBeNull();
  });

  it('экспортирует и импортирует резервную копию', async () => {
    const run = {
      runId: 'run-backup',
      implementationId: 5 as const,
      savedAt: new Date().toISOString(),
      result: createSimulationResult(),
      parameters: createDefaultParameters(),
    };
    await storageService.saveRun(run);

    const backup = await storageService.exportBackup();
    expect(backup.format).toBe('storage-efficiency-model-backup');
    expect(backup.implementations).toHaveLength(5);
    expect(backup.runs.length).toBeGreaterThanOrEqual(1);

    await storageService.clearAll();
    await storageService.init();
    expect(await storageService.listRuns()).toHaveLength(0);

    await storageService.importBackup(backup);
    const restoredRuns = await storageService.listRuns();
    expect(restoredRuns.some((item) => item.runId === 'run-backup')).toBe(true);
  });
});
