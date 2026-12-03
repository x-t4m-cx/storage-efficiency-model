#!/usr/bin/env node
/**
 * Проверка собранного приложения в реальном браузере (Chrome) через DevTools Protocol.
 *
 * Зачем: интеграционные требования ТЗ (загрузка Pyodide, SciPy, работа Web Worker, расчёт,
 * таблицы контрольных точек, IndexedDB) нельзя проверить в jsdom — нужен настоящий браузер
 * с WebAssembly и Worker.
 *
 * Запуск (preview-сервер должен быть уже поднят):
 *   node scripts/verify-app.mjs --url http://127.0.0.1:4173/
 *
 * Скрипт сам находит Chrome, поднимает headless-экземпляр, ждёт готовности вычислительного
 * ядра, запускает моделирование, проверяет таблицу контрольных точек и перезагрузку страницы.
 * Код возврата 0 — все проверки пройдены.
 */

import { spawn } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const args = process.argv.slice(2);
function argValue(name, fallback) {
  const index = args.indexOf(name);
  return index >= 0 && args[index + 1] ? args[index + 1] : fallback;
}

const APP_URL = argValue('--url', 'http://127.0.0.1:4173/');
const DEBUG_PORT = Number(argValue('--port', '9333'));
const TIMEOUT_MS = Number(argValue('--timeout', '300000'));
/** Каталог для скриншотов; если не задан — скриншоты не делаются. */
const SHOTS_DIR = argValue('--shots', null);

const CHROME_CANDIDATES = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
];

const results = [];
let failures = 0;

function pass(name, detail = '') {
  results.push({ name, ok: true, detail });
  console.log(`  PASS  ${name}${detail ? ' — ' + detail : ''}`);
}

function fail(name, detail = '') {
  failures += 1;
  results.push({ name, ok: false, detail });
  console.log(`  FAIL  ${name}${detail ? ' — ' + detail : ''}`);
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function findChrome() {
  const { existsSync } = await import('node:fs');
  for (const candidate of CHROME_CANDIDATES) {
    if (existsSync(candidate)) return candidate;
  }
  throw new Error('Не найден Chrome/Edge. Проверка в браузере невозможна.');
}

/** Минимальный клиент DevTools Protocol поверх встроенного WebSocket. */
class CdpSession {
  constructor(ws) {
    this.ws = ws;
    this.id = 0;
    this.pending = new Map();
    this.events = [];
    ws.addEventListener('message', (event) => {
      const data = JSON.parse(typeof event.data === 'string' ? event.data : '');
      if (data.id && this.pending.has(data.id)) {
        const { resolve, reject } = this.pending.get(data.id);
        this.pending.delete(data.id);
        if (data.error) reject(new Error(data.error.message));
        else resolve(data.result);
        return;
      }
      if (data.method) this.events.push(data);
    });
  }

  /** Сообщения консоли и необработанные исключения страницы. */
  diagnostics() {
    const lines = [];
    for (const event of this.events) {
      if (event.method === 'Runtime.consoleAPICalled') {
        const args = (event.params.args ?? []).map((arg) => arg.value ?? arg.description ?? arg.type).join(' ');
        lines.push(`[${event.params.type}] ${args}`);
      } else if (event.method === 'Runtime.exceptionThrown') {
        lines.push(`[exception] ${event.params.exceptionDetails?.exception?.description ?? event.params.exceptionDetails?.text}`);
      } else if (event.method === 'Log.entryAdded') {
        lines.push(`[log:${event.params.entry.level}] ${event.params.entry.text}`);
      }
    }
    return lines.slice(-40);
  }

  send(method, params = {}) {
    const id = ++this.id;
    this.ws.send(JSON.stringify({ id, method, params }));
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      setTimeout(() => {
        if (this.pending.has(id)) {
          this.pending.delete(id);
          reject(new Error(`CDP таймаут: ${method}`));
        }
      }, 60000);
    });
  }

  async evaluate(expression, awaitPromise = false) {
    const result = await this.send('Runtime.evaluate', {
      expression,
      awaitPromise,
      returnByValue: true,
      userGesture: true,
    });
    if (result.exceptionDetails) {
      throw new Error(result.exceptionDetails.exception?.description ?? 'ошибка в evaluate');
    }
    return result.result?.value;
  }

  async waitFor(expression, description, timeoutMs = 180000) {
    const deadline = Date.now() + timeoutMs;
    let last;
    while (Date.now() < deadline) {
      try {
        last = await this.evaluate(expression);
        if (last) return last;
      } catch (error) {
        last = error.message;
      }
      await sleep(500);
    }
    throw new Error(`Не дождались: ${description}. Последнее значение: ${JSON.stringify(last)}`);
  }

  /** Скриншот текущей страницы в PNG. */
  async screenshot(directory, fileName) {
    const { data } = await this.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true });
    mkdirSync(directory, { recursive: true });
    const path = join(directory, fileName);
    writeFileSync(path, Buffer.from(data, 'base64'));
    return path;
  }
}

async function collectTargets() {
  const response = await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/list`);
  return response.json();
}

async function main() {
  const chromePath = await findChrome();
  const profileDir = mkdtempSync(join(tmpdir(), 'sem-verify-'));
  console.log(`Приложение: ${APP_URL}`);
  console.log(`Браузер:    ${chromePath}`);

  const chrome = spawn(
    chromePath,
    [
      '--headless=new',
      '--disable-gpu',
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-background-timer-throttling',
      '--disable-renderer-backgrounding',
      '--disable-features=Translate,MediaRouter',
      '--remote-allow-origins=*',
      `--remote-debugging-port=${DEBUG_PORT}`,
      `--user-data-dir=${profileDir}`,
      APP_URL,
    ],
    { stdio: 'ignore', detached: false },
  );

  let session = null;
  try {
    // Ждём появления страницы Chrome
    let pageTarget = null;
    const deadline = Date.now() + 60000;
    while (Date.now() < deadline) {
      try {
        const targets = await collectTargets();
        pageTarget = targets.find((t) => t.type === 'page' && t.url.startsWith('http'));
        if (pageTarget) break;
      } catch {
        /* Chrome ещё не поднялся */
      }
      await sleep(500);
    }
    if (!pageTarget) throw new Error('Chrome не открыл страницу приложения');

    const ws = new WebSocket(pageTarget.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      ws.addEventListener('open', resolve, { once: true });
      ws.addEventListener('error', () => reject(new Error('WebSocket к Chrome не открылся')), { once: true });
    });
    session = new CdpSession(ws);

    await session.send('Runtime.enable');
    await session.send('Page.enable');
    await session.send('Log.enable');

    console.log('\nПроверки:');

    // 1. Страница отрисовалась
    await session.waitFor('document.readyState === "complete"', 'готовность DOM', 60000);
    const title = await session.evaluate('document.title');
    title.includes('хранилищ') ? pass('Заголовок страницы', title) : fail('Заголовок страницы', String(title));

    const rootHtml = await session.evaluate('document.getElementById("root")?.innerHTML?.length ?? 0');
    rootHtml > 500 ? pass('React отрендерился', `${rootHtml} символов`) : fail('React отрендерился', `${rootHtml} символов`);

    // 2. Нет запросов к внешним серверам (приложение работает автономно)
    const externalResources = await session.evaluate(
      `performance.getEntriesByType("resource").map(r => r.name).filter(n => !n.startsWith(location.origin))`,
    );
    externalResources.length === 0
      ? pass('Нет запросов к внешним серверам')
      : fail('Нет запросов к внешним серверам', externalResources.slice(0, 5).join(', '));

    // 3. Вычислительное ядро готово (Pyodide + NumPy + SciPy загружены локально)
    const statusSelector = '[data-testid="compute-status"]';
    try {
      await session.waitFor(
        `document.querySelector('${statusSelector}')?.getAttribute('data-stage') === 'ready'`,
        'готовность вычислительного ядра',
        TIMEOUT_MS,
      );
    } catch (waitError) {
      const diagnostics = await session.evaluate(`(() => {
        const element = document.querySelector('${statusSelector}');
        return {
          stage: element ? element.getAttribute('data-stage') : null,
          text: element ? element.textContent : null,
          body: document.body.innerText.slice(0, 1500),
        };
      })()`);
      console.log('\n--- ДИАГНОСТИКА ---');
      console.log(JSON.stringify(diagnostics, null, 2));
      const consoleLines = session.diagnostics();
      console.log('--- КОНСОЛЬ БРАУЗЕРА ---');
      console.log(consoleLines.length ? consoleLines.join('\n') : '(пусто)');
      throw waitError;
    }
    const statusText = await session.evaluate(`document.querySelector('${statusSelector}')?.textContent?.trim()`);
    pass('Pyodide + NumPy + SciPy загружены локально', statusText);

    // Ресурсы Pyodide не видны в page-context (их грузит Worker), поэтому проверяем
    // доступность локальных файлов прямыми запросами и факт установки Python-модели в воркере.
    const localAssets = await session.evaluate(
      `(async () => {
        const core = ['pyodide/pyodide.mjs', 'pyodide/pyodide.asm.wasm', 'pyodide/python_stdlib.zip', 'pyodide/manifest.json'];
        const results = {};
        for (const path of core) {
          try {
            const response = await fetch(path, { method: 'HEAD' });
            results[path] = response.ok;
          } catch (error) {
            results[path] = false;
          }
        }
        try {
          const manifest = await fetch('pyodide/manifest.json').then((r) => r.json());
          const names = (manifest.packages ?? []).map((item) => item.fileName ?? item.file_name).filter(Boolean);
          for (const name of names) {
            try {
              const response = await fetch('pyodide/' + name, { method: 'HEAD' });
              results[name] = response.ok;
            } catch (error) {
              results[name] = false;
            }
          }
        } catch (error) {
          results['manifest'] = false;
        }
        return results;
      })()`,
      true,
    );
    const failedAssets = Object.entries(localAssets ?? {}).filter(([, ok]) => !ok).map(([name]) => name);
    const checkedCount = Object.keys(localAssets ?? {}).length;
    failedAssets.length === 0 && checkedCount > 0
      ? pass('Файлы Pyodide/пакетов доступны локально', `${checkedCount} файлов`)
      : fail('Файлы Pyodide/пакетов доступны локально', failedAssets.join(', '));

    const modelInstalled = session
      .diagnostics()
      .some((line) => line.includes('Python-модель установлена'));
    modelInstalled
      ? pass('Python-модель установлена в Pyodide внутри Web Worker')
      : fail('Python-модель установлена в Pyodide внутри Web Worker');

    // 4. Запуск моделирования (кнопка находится на вкладке «Параметры модели»)
    await session.evaluate(`location.hash = '#/parameters'`);
    await sleep(500);
    const runButton = '[data-testid="run-model"]';
    const hasButton = await session.evaluate(`!!document.querySelector('${runButton}')`);
    if (!hasButton) {
      fail('Кнопка запуска моделирования найдена');
    } else {
      pass('Кнопка запуска моделирования найдена');
      await session.evaluate(`document.querySelector('${runButton}').click()`);
      await session.waitFor(
        `["ok","error"].includes(document.querySelector('[data-testid="run-status"]')?.getAttribute('data-state') ?? '')`,
        'завершение расчёта',
        TIMEOUT_MS,
      );
      const runState = await session.evaluate(
        `document.querySelector('[data-testid="run-status"]')?.getAttribute('data-state')`,
      );
      const runText = await session.evaluate(
        `document.querySelector('[data-testid="run-status"]')?.textContent?.trim()`,
      );
      runState === 'ok' ? pass('Моделирование выполнено', String(runText)) : fail('Моделирование выполнено', String(runText));
    }

    // 5. Таблица контрольных точек
    await session.evaluate(`location.hash = '#/state'`);
    await session.waitFor(
      `!!document.querySelector('[data-testid="control-points-table"]')`,
      'таблица контрольных точек',
      60000,
    );
    const rows = await session.evaluate(
      `document.querySelectorAll('[data-testid="control-points-table"] tbody tr[data-control-point]').length`,
    );
    rows === 5 ? pass('Пять контрольных точек в таблице') : fail('Пять контрольных точек в таблице', `строк: ${rows}`);

    // 5b. В браузере используется именно SciPy-интегратор (не резервный РК4).
    const method = await session.evaluate(
      `document.querySelector('[data-testid="diagnostics-method"]')?.textContent?.trim() ?? null`,
    );
    method && method !== 'RK4-fallback'
      ? pass('Интегратор SciPy использован в браузере', String(method))
      : fail('Интегратор SciPy использован в браузере', String(method));

    // 6. Значения конечны и не пусты
    const finite = await session.evaluate(`
      (() => {
        const cells = [...document.querySelectorAll('[data-testid="control-points-table"] tbody tr[data-control-point] td')];
        const nums = cells.map(c => Number(c.textContent.replace(/\\s/g, '').replace(',', '.')))
          .filter(v => !Number.isNaN(v));
        return nums.length > 0 && nums.every(Number.isFinite);
      })()
    `);
    finite ? pass('Значения в таблице конечны') : fail('Значения в таблице конечны');

    // 6b. Скриншоты разделов (если запрошены) — до перезагрузки, пока результаты в памяти.
    if (SHOTS_DIR) {
      await session.evaluate(`location.hash = '#/'`);
      await sleep(1200);
      await session.screenshot(SHOTS_DIR, '01-dashboard.png');

      await session.evaluate(`location.hash = '#/parameters'`);
      await sleep(1200);
      await session.screenshot(SHOTS_DIR, '02-parameters.png');

      await session.evaluate(`location.hash = '#/state'`);
      await sleep(1200);
      await session.screenshot(SHOTS_DIR, '03-system-state.png');

      await session.evaluate(`location.hash = '#/graphs'`);
      await sleep(5000);
      await session.screenshot(SHOTS_DIR, '04-graphs.png');

      await session.evaluate(`location.hash = '#/disturbances'`);
      await sleep(5000);
      await session.screenshot(SHOTS_DIR, '05-disturbances.png');

      pass('Скриншоты разделов сохранены', SHOTS_DIR);
    }

    // 7. Перезагрузка страницы на вложенном URL (HashRouter + GitHub Pages)
    await session.evaluate(`location.hash = '#/state'`);
    await sleep(800);
    await session.send('Page.reload', { ignoreCache: false });
    await sleep(1500);
    await session.waitFor('document.readyState === "complete"', 'перезагрузка страницы', 60000);
    const hash = await session.evaluate('location.hash');
    hash.includes('/state') ? pass('Вложенный URL сохраняется после перезагрузки', hash) : fail('Вложенный URL сохраняется после перезагрузки', hash);

    // 8. IndexedDB доступна
    const idbOk = await session.evaluate(
      `(async () => { const dbs = await indexedDB.databases(); return dbs.map(d => d.name); })()`,
      true,
    );
    Array.isArray(idbOk) ? pass('IndexedDB доступна', JSON.stringify(idbOk)) : fail('IndexedDB доступна');
  } finally {
    try {
      session?.ws.close();
    } catch {
      /* ignore */
    }
    chrome.kill();
    await sleep(500);
    try {
      rmSync(profileDir, { recursive: true, force: true });
    } catch {
      /* ignore */
    }
  }

  const passed = results.filter((r) => r.ok).length;
  console.log(`\nИтого: ${passed}/${results.length} проверок пройдено, провалов: ${failures}`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((error) => {
  console.error('\nПроверка в браузере не выполнена:', error.message);
  process.exit(1);
});

