import { describe, expect, it, beforeEach } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { SystemState } from '@/pages/SystemState';
import { Parameters } from '@/pages/Parameters';
import { useAppStore } from '@/store/appStore';
import { createDefaultParameters } from '@/constants/modelMetadata';
import { createSimulationResult } from '../fixtures/simulationResult';
import type { ImplementationId, ImplementationRecord } from '@/types';

function buildImplementation(id: ImplementationId): ImplementationRecord {
  return {
    id,
    name: `Реализация ${id}`,
    parameters: createDefaultParameters(),
    updatedAt: new Date().toISOString(),
    lastRunId: null,
  };
}

function seedStore(withResult: boolean): void {
  useAppStore.setState({
    bootstrapped: true,
    bootstrapError: null,
    implementations: {
      1: buildImplementation(1),
      2: buildImplementation(2),
      3: buildImplementation(3),
      4: buildImplementation(4),
      5: buildImplementation(5),
    },
    activeImplementationId: 1,
    results: withResult ? { 1: createSimulationResult() } : {},
    computeStatus: { stage: 'ready', message: 'Вычислительное ядро готово', progress: 1, error: null },
    modelInfo: null,
    runStatus: { state: 'idle', message: '' },
    lastComputedAt: null,
    savedRuns: [],
  });
}

beforeEach(() => {
  seedStore(true);
});

describe('SystemState', () => {
  it('показывает ровно пять контрольных точек с 14 характеристиками', () => {
    render(
      <MemoryRouter>
        <SystemState />
      </MemoryRouter>,
    );

    const rows = document.querySelectorAll('[data-testid="control-points-table"] tbody tr[data-control-point]');
    expect(rows).toHaveLength(5);

    const headerCells = document.querySelectorAll('[data-testid="control-points-table"] thead th');
    // «Точка» + «t» + 14 характеристик
    expect(headerCells).toHaveLength(16);

    for (let index = 0; index < 5; index += 1) {
      expect(document.querySelector(`[data-control-point="${index}"]`)).not.toBeNull();
    }
  });

  it('показывает пустое состояние без результата', () => {
    seedStore(false);
    render(
      <MemoryRouter>
        <SystemState />
      </MemoryRouter>,
    );
    expect(screen.getByText(/Результатов расчёта нет/i)).toBeInTheDocument();
  });
});

describe('Parameters', () => {
  it('показывает пять реализаций и кнопку запуска', () => {
    render(
      <MemoryRouter>
        <Parameters />
      </MemoryRouter>,
    );
    expect(screen.getByTestId('implementation-1')).toBeInTheDocument();
    expect(screen.getByTestId('implementation-5')).toBeInTheDocument();
    expect(screen.getByTestId('run-model')).toBeEnabled();
  });

  it('блокирует запуск, когда ядро не готово', () => {
    useAppStore.setState({
      computeStatus: { stage: 'loading-pyodide', message: 'Загрузка', progress: 0.1, error: null },
    });
    render(
      <MemoryRouter>
        <Parameters />
      </MemoryRouter>,
    );
    expect(screen.getByTestId('run-model')).toBeDisabled();
  });

  it('показывает ошибки валидации и блокирует запуск', () => {
    const record = buildImplementation(1);
    useAppStore.setState({
      implementations: {
        ...useAppStore.getState().implementations,
        1: {
          ...record,
          parameters: { ...record.parameters, solver: { ...record.parameters.solver, tEnd: 0 } },
        },
      },
    });
    render(
      <MemoryRouter>
        <Parameters />
      </MemoryRouter>,
    );
    expect(screen.getByTestId('validation-summary')).toBeInTheDocument();
    expect(screen.getByTestId('run-model')).toBeDisabled();
  });

  it('переключает активную реализацию', () => {
    render(
      <MemoryRouter>
        <Parameters />
      </MemoryRouter>,
    );
    act(() => {
      screen.getByTestId('implementation-3').click();
    });
    expect(useAppStore.getState().activeImplementationId).toBe(3);
  });
});
