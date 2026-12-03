import { describe, expect, it } from 'vitest';
import { exportService } from '@/services/exportService';
import { createDefaultParameters } from '@/constants/modelMetadata';
import { createSimulationResult } from '../fixtures/simulationResult';
import type { ExportInput } from '@/services/contracts';

/** jsdom реализует Blob без методов text()/arrayBuffer() — читаем через FileReader. */
async function blobToArrayBuffer(blob: Blob): Promise<ArrayBuffer> {
  return new Promise<ArrayBuffer>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onerror = () => reject(reader.error instanceof Error ? reader.error : new Error('Ошибка чтения Blob'));
    reader.readAsArrayBuffer(blob);
  });
}

async function blobToText(blob: Blob): Promise<string> {
  return new TextDecoder('utf-8').decode(await blobToArrayBuffer(blob));
}

function buildInput(): ExportInput {
  return {
    result: createSimulationResult(),
    parameters: createDefaultParameters(),
    implementationName: 'Реализация 1',
    modelInfo: {
      modelVersion: '1.0.0',
      variables: [],
      equations: [],
      auxiliaryFunctionCount: 150,
      missingData: [
        { id: 'M1', title: 'Вспомогательные функции f1…f150', detail: 'нет выражений' },
      ],
    },
  };
}

describe('exportService — CSV', () => {
  it('начинается с UTF-8 BOM (EF BB BF)', async () => {
    const bytes = new Uint8Array(await blobToArrayBuffer(exportService.buildCsv(buildInput())));
    expect(Array.from(bytes.slice(0, 3))).toEqual([0xef, 0xbb, 0xbf]);
  });

  it('содержит заголовок с 14 характеристиками и 5 возмущениями', async () => {
    const text = await blobToText(exportService.buildCsv(buildInput()));
    const [header] = text.split(/\r?\n/);
    expect(header).toContain('time');
    for (let i = 1; i <= 14; i += 1) expect(header).toContain(`X${i}`);
    for (let i = 1; i <= 5; i += 1) expect(header).toContain(`zeta${i}`);
    expect(header).toContain(';');
  });

  it('содержит по строке на каждый момент времени', async () => {
    const input = buildInput();
    const text = await blobToText(exportService.buildCsv(input));
    const lines = text.trimEnd().split(/\r?\n/);
    expect(lines).toHaveLength(input.result.time.length + 1);
  });

  it('не использует экспоненциальную запись', async () => {
    const text = await blobToText(exportService.buildCsv(buildInput()));
    expect(text.toLowerCase()).not.toMatch(/e[+-]\d/);
  });
});

describe('exportService — JSON', () => {
  it('содержит полную конфигурацию, результаты и пометку о недостающих данных', async () => {
    const input = buildInput();
    const text = await blobToText(exportService.buildJson(input));
    const parsed = JSON.parse(text) as Record<string, unknown>;
    expect(typeof parsed['format']).toBe('string');
    expect(parsed['application']).toBeTruthy();
    expect(parsed['implementation']).toBeTruthy();
    expect(parsed['parameters']).toBeTruthy();
    expect(parsed['results']).toBeTruthy();
    expect(Array.isArray(parsed['missingData'])).toBe(true);
    expect((parsed['missingData'] as unknown[]).length).toBeGreaterThan(0);
    const results = parsed['results'] as { time: unknown[]; controlPoints: unknown[] };
    expect(results.time).toHaveLength(input.result.time.length);
    expect(results.controlPoints).toHaveLength(5);
  });
});

describe('exportService — HTML-отчёт', () => {
  it('является автономным документом с таблицами и предупреждением', async () => {
    const html = await blobToText(exportService.buildHtmlReport(buildInput()));
    expect(html).toContain('<!DOCTYPE html>');
    expect(html).toContain('<html');
    expect(html).toContain('Контрольные точки');
    expect(html).toContain('X1');
    expect(html).toContain('отсутству');
    expect(html).toContain('Реализация 1');
    expect(html).not.toMatch(/<script[^>]+src="https?:/i);
    expect(html).not.toMatch(/<link[^>]+href="https?:/i);
  });
});

describe('exportService — имена файлов', () => {
  it('строит имя с отметкой времени', () => {
    const name = exportService.buildFileName('experiment', 'csv', new Date('2026-03-04T05:06:07Z'));
    expect(name).toMatch(/\.csv$/);
    expect(name).toMatch(/2026/);
  });
});
