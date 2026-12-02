#!/usr/bin/env node
/**
 * Подготовка локального (offline) Pyodide для приложения.
 *
 * Что делает скрипт:
 *  1. Копирует ядро Pyodide из `node_modules/pyodide` в `public/pyodide/`:
 *     pyodide.mjs, pyodide.asm.js, pyodide.asm.wasm, python_stdlib.zip, pyodide-lock.json.
 *  2. Читает `pyodide-lock.json`, вычисляет транзитивное замыкание зависимостей для
 *     `numpy` и `scipy` (scipy → numpy, openblas) и скачивает соответствующие файлы
 *     (`.whl` и `.zip`-dynlib) с ПИНЕННОГО источника jsDelivr ТОЛЬКО на этапе подготовки
 *     репозитория/CI. Каждый файл проверяется по sha256 из lock-файла.
 *  3. Пишет `public/pyodide/manifest.json` (версии, размеры, sha256, дата, источник).
 *  4. Печатает суммарный размер и раскладку по компонентам.
 *
 * Скрипт идемпотентен: уже выгруженные и целые файлы повторно не скачиваются.
 *
 * ВАЖНО: это единственное место в проекте, где во время подготовки допускается сеть.
 * Само приложение (и Web Worker) после сборки НЕ обращается ни к каким внешним серверам:
 * Pyodide/NumPy/SciPy загружаются из `public/pyodide/` по `import.meta.env.BASE_URL`.
 *
 * Использование:
 *   node scripts/vendor-pyodide.mjs            # выгрузить/дополнить (идемпотентно)
 *   node scripts/vendor-pyodide.mjs --force    # перекачать всё заново
 *   node scripts/vendor-pyodide.mjs --check    # только проверить целостность (без сети)
 *
 * Коды выхода: 0 — успех/всё на месте; 1 — ошибка/чего-то не хватает.
 */

import { createHash } from 'node:crypto';
import {
  copyFile,
  mkdir,
  readFile,
  rename,
  stat,
  unlink,
  writeFile,
} from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(SCRIPT_DIR, '..');
const PYODIDE_SOURCE_DIR = path.join(PROJECT_ROOT, 'node_modules', 'pyodide');
const TARGET_DIR = path.join(PROJECT_ROOT, 'public', 'pyodide');
const MANIFEST_FILE = path.join(TARGET_DIR, 'manifest.json');

/** Версия Pyodide зафиксирована ТЗ; при обновлении менять осознанно (lock-файл, скрипт, docs). */
const PINNED_PYODIDE_VERSION = '0.27.8';
/** Пинованные версии Python-пакетов (сверяются с lock-файлом, а не задаются вручную). */
const PINNED_PACKAGE_VERSIONS = { numpy: '2.0.2', scipy: '1.14.1' };
/**
 * Единственный разрешённый источник сети — подготовка репозитория.
 * jsDelivr отдаёт те же файлы, что и официальный pyodide CDN, но с явным пинованием версии.
 */
const DOWNLOAD_BASE_URL = `https://cdn.jsdelivr.net/pyodide/v${PINNED_PYODIDE_VERSION}/full/`;
/** Файлы ядра, необходимые ESM-воркеру (loadPyodide + python_stdlib + lock). */
const CORE_FILES = [
  'pyodide.mjs',
  'pyodide.asm.js',
  'pyodide.asm.wasm',
  'python_stdlib.zip',
  'pyodide-lock.json',
];
/** Пакеты, которые нужны математической модели; зависимости добираются из lock-файла. */
const ROOT_PACKAGES = ['numpy', 'scipy'];

const MODE = process.argv.includes('--force')
  ? 'force'
  : process.argv.includes('--check')
    ? 'check'
    : 'default';

const log = (message) => process.stdout.write(`${message}\n`);
const warn = (message) => process.stderr.write(`[предупреждение] ${message}\n`);

class VendorError extends Error {}

function fail(message) {
  throw new VendorError(message);
}

function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes < 0) return '?';
  const units = ['Б', 'КиБ', 'МиБ', 'ГиБ'];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  const digits = unit === 0 ? 0 : value >= 100 ? 0 : value >= 10 ? 1 : 2;
  return `${value.toFixed(digits)} ${units[unit]} (${bytes.toLocaleString('ru-RU').replace(/\u00a0/g, ' ')} Б)`;
}

async function fileExists(filePath) {
  try {
    const info = await stat(filePath);
    return info.isFile();
  } catch {
    return false;
  }
}

async function sha256OfFile(filePath) {
  const buffer = await readFile(filePath);
  return createHash('sha256').update(buffer).digest('hex');
}

async function writeFileAtomic(filePath, data) {
  const tempPath = `${filePath}.tmp-${process.pid}-${Date.now()}`;
  await writeFile(tempPath, data);
  try {
    await rename(tempPath, filePath);
  } catch (error) {
    // Windows: rename поверх существующего файла может не сработать — удаляем цель и повторяем.
    if (error && (error.code === 'EEXIST' || error.code === 'EPERM')) {
      await unlink(filePath).catch(() => undefined);
      await rename(tempPath, filePath);
    } else {
      await unlink(tempPath).catch(() => undefined);
      throw error;
    }
  }
}

async function copyFileAtomic(sourcePath, targetPath) {
  const tempPath = `${targetPath}.tmp-${process.pid}-${Date.now()}`;
  await copyFile(sourcePath, tempPath);
  try {
    await rename(tempPath, targetPath);
  } catch (error) {
    if (error && (error.code === 'EEXIST' || error.code === 'EPERM')) {
      await unlink(targetPath).catch(() => undefined);
      await rename(tempPath, targetPath);
    } else {
      await unlink(tempPath).catch(() => undefined);
      throw error;
    }
  }
}

async function readJson(filePath, description) {
  try {
    return JSON.parse(await readFile(filePath, 'utf8'));
  } catch (error) {
    fail(`Не удалось прочитать ${description} (${filePath}): ${error instanceof Error ? error.message : String(error)}`);
  }
}

/** Транзитивное замыкание зависимостей пакетов по lock-файлу. */
function resolvePackageClosure(lockFile, roots) {
  const packages = lockFile.packages ?? {};
  const closure = new Map();
  const visiting = new Set();

  const visit = (name) => {
    if (closure.has(name)) return;
    if (visiting.has(name)) fail(`Циклическая зависимость пакетов Pyodide: ${[...visiting, name].join(' → ')}`);
    const entry = packages[name];
    if (!entry) {
      fail(`В pyodide-lock.json нет записи для пакета "${name}". Проверьте целостность node_modules/pyodide.`);
    }
    visiting.add(name);
    for (const dependency of entry.depends ?? []) visit(dependency);
    visiting.delete(name);
    closure.set(name, entry);
  };

  for (const root of roots) visit(root);
  return closure;
}

async function downloadWithIntegrity({ url, targetPath, sha256, expectedBytes }) {
  let response;
  try {
    response = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(180_000) });
  } catch (error) {
    fail(
      `Не удалось скачать ${url}: ${error instanceof Error ? error.message : String(error)}.\n` +
        'Подготовка Pyodide требует сеть. Проверьте доступ к cdn.jsdelivr.net и повторите запуск.',
    );
  }
  if (!response.ok) {
    fail(`Источник вернул HTTP ${response.status} ${response.statusText} для ${url}.`);
  }
  const buffer = new Uint8Array(await response.arrayBuffer());
  if (expectedBytes && buffer.byteLength !== expectedBytes) {
    warn(`Размер ${path.basename(targetPath)} (${buffer.byteLength} Б) не совпал с ожидаемым (${expectedBytes} Б).`);
  }
  const actualSha256 = createHash('sha256').update(buffer).digest('hex');
  if (actualSha256 !== sha256) {
    fail(
      `Контрольная сумма не совпала для ${url}.\n` +
        `  ожидалось: ${sha256}\n  получено:  ${actualSha256}\n` +
        'Файл повреждён или источник отдал другую версию — выгрузка остановлена.',
    );
  }
  await writeFileAtomic(targetPath, buffer);
  return buffer.byteLength;
}

/** Загрузка с ограничением параллелизма. */
async function runWithConcurrency(items, limit, worker) {
  const results = new Array(items.length);
  let nextIndex = 0;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (nextIndex < items.length) {
      const index = nextIndex;
      nextIndex += 1;
      results[index] = await worker(items[index], index);
    }
  });
  await Promise.all(runners);
  return results;
}

async function main() {
  const startedAt = Date.now();
  log('=== Подготовка локального Pyodide (offline, без обращений к сети во время работы приложения) ===');
  log(`Проект:          ${PROJECT_ROOT}`);
  log(`Источник ядра:   ${PYODIDE_SOURCE_DIR}`);
  log(`Каталог выгрузки:${' '}${TARGET_DIR}`);
  log(`Режим:           ${MODE === 'force' ? 'перекачать всё (--force)' : MODE === 'check' ? 'только проверка (--check)' : 'идемпотентная выгрузка'}`);
  log(`Пинованная версия Pyodide: ${PINNED_PYODIDE_VERSION}`);
  log(`Источник пакетов (только этап подготовки): ${DOWNLOAD_BASE_URL}`);
  log('');

  if (!(await fileExists(path.join(PYODIDE_SOURCE_DIR, 'pyodide-lock.json')))) {
    fail(
      `Не найден ${path.join(PYODIDE_SOURCE_DIR, 'pyodide-lock.json')}.\n` +
        'Установите зависимости проекта (pnpm install) — скрипт не устанавливает пакеты сам.',
    );
  }

  const sourcePackageJson = await readJson(path.join(PYODIDE_SOURCE_DIR, 'package.json'), 'package.json пакета pyodide');
  const lockFile = await readJson(path.join(PYODIDE_SOURCE_DIR, 'pyodide-lock.json'), 'pyodide-lock.json');

  if (sourcePackageJson.version !== PINNED_PYODIDE_VERSION) {
    fail(
      `В node_modules установлен Pyodide ${sourcePackageJson.version}, а проект рассчитан на ${PINNED_PYODIDE_VERSION}.\n` +
        'Обновите зависимости (pnpm install) или осознанно поменяйте PINNED_PYODIDE_VERSION вместе с docs.',
    );
  }
  if (lockFile.info?.version !== PINNED_PYODIDE_VERSION) {
    fail(`pyodide-lock.json описывает версию ${lockFile.info?.version}, ожидалась ${PINNED_PYODIDE_VERSION}.`);
  }

  log(`Pyodide ${lockFile.info.version}, Python ${lockFile.info.python}, ABI ${lockFile.info.abi_version}, ${lockFile.info.platform}`);

  for (const [name, expectedVersion] of Object.entries(PINNED_PACKAGE_VERSIONS)) {
    const entry = lockFile.packages?.[name];
    if (!entry) fail(`В pyodide-lock.json отсутствует пакет "${name}".`);
    if (entry.version !== expectedVersion) {
      fail(`Пакет ${name} в lock-файле версии ${entry.version}, а ТЗ фиксирует ${expectedVersion}. Пакеты переопределять нельзя.`);
    }
  }

  await mkdir(TARGET_DIR, { recursive: true });

  // --- 1. Ядро -------------------------------------------------------------
  log('\n[1/3] Копирование ядра Pyodide из node_modules/pyodide…');
  const coreManifest = [];
  for (const fileName of CORE_FILES) {
    const sourcePath = path.join(PYODIDE_SOURCE_DIR, fileName);
    const targetPath = path.join(TARGET_DIR, fileName);
    if (!(await fileExists(sourcePath))) {
      fail(`В node_modules/pyodide отсутствует файл ядра "${fileName}". Установка зависимостей повреждена.`);
    }
    const sourceSha256 = await sha256OfFile(sourcePath);
    const sourceBytes = (await stat(sourcePath)).size;
    const targetExists = await fileExists(targetPath);
    const targetSha256 = targetExists ? await sha256OfFile(targetPath) : null;

    let action;
    if (MODE === 'check') {
      if (targetSha256 !== sourceSha256) {
        fail(`Проверка не пройдена: ${fileName} отсутствует или повреждён в public/pyodide.`);
      }
      action = 'в порядке';
    } else if (targetSha256 === sourceSha256 && MODE !== 'force') {
      action = 'уже есть';
    } else {
      await copyFileAtomic(sourcePath, targetPath);
      action = 'скопировано';
    }

    coreManifest.push({ role: 'core', fileName, bytes: sourceBytes, sha256: sourceSha256 });
    log(`  • ${fileName.padEnd(20)} ${formatBytes(sourceBytes).padEnd(42)} ${action}`);
  }

  // --- 2. Пакеты -----------------------------------------------------------
  log('\n[2/3] Пакеты Python (numpy → scipy, транзитивные зависимости из pyodide-lock.json)…');
  const closure = resolvePackageClosure(lockFile, ROOT_PACKAGES);
  log(
    `  Замыкание зависимостей: ${[...closure.keys()]
      .map((name) => `${name}@${closure.get(name).version}`)
      .join(', ')}`,
  );

  const packageEntries = [...closure.entries()].map(([name, entry]) => ({
    name,
    entry,
    fileName: entry.file_name,
    sha256: entry.sha256,
    targetPath: path.join(TARGET_DIR, entry.file_name),
    url: `${DOWNLOAD_BASE_URL}${entry.file_name}`,
  }));

  for (const item of packageEntries) {
    if (!item.fileName) fail(`В lock-файле для пакета "${item.name}" нет поля file_name.`);
    if (!item.sha256) fail(`В lock-файле для пакета "${item.name}" нет sha256 — проверка целостности невозможна.`);
  }

  const packageManifest = await runWithConcurrency(packageEntries, 3, async (item) => {
    const exists = await fileExists(item.targetPath);
    const currentSha256 = exists ? await sha256OfFile(item.targetPath) : null;

    if (MODE === 'check') {
      if (currentSha256 !== item.sha256) {
        fail(`Проверка не пройдена: пакет ${item.fileName} отсутствует или повреждён в public/pyodide.`);
      }
      const bytes = (await stat(item.targetPath)).size;
      log(`  • ${item.fileName.padEnd(64)} ${formatBytes(bytes).padEnd(42)} в порядке`);
      return { ...describePackage(item), bytes };
    }

    if (currentSha256 === item.sha256 && MODE !== 'force') {
      const bytes = (await stat(item.targetPath)).size;
      log(`  • ${item.fileName.padEnd(64)} ${formatBytes(bytes).padEnd(42)} уже есть`);
      return { ...describePackage(item), bytes };
    }

    log(`  ↓ ${item.fileName} ← ${item.url}`);
    const bytes = await downloadWithIntegrity({
      url: item.url,
      targetPath: item.targetPath,
      sha256: item.sha256,
    });
    log(`  • ${item.fileName.padEnd(64)} ${formatBytes(bytes).padEnd(42)} скачано, sha256 совпал`);
    return { ...describePackage(item), bytes };
  });

  // --- 3. Манифест ---------------------------------------------------------
  log('\n[3/3] manifest.json…');
  const coreBytes = coreManifest.reduce((sum, file) => sum + file.bytes, 0);
  const packageBytes = packageManifest.reduce((sum, file) => sum + file.bytes, 0);
  const totals = {
    coreBytes,
    packageBytes,
    totalBytes: coreBytes + packageBytes,
    fileCount: coreManifest.length + packageManifest.length,
  };
  const manifest = {
    generatedAt: new Date().toISOString(),
    generatedBy: 'scripts/vendor-pyodide.mjs',
    note:
      'Локальная копия Pyodide для полностью клиентского приложения. Сгенерировано скриптом подготовки; ' +
      'в git не коммитится (см. .gitignore). Во время работы приложения сеть не используется.',
    source: DOWNLOAD_BASE_URL,
    pyodide: {
      version: lockFile.info.version,
      python: lockFile.info.python,
      abiVersion: lockFile.info.abi_version,
      platform: lockFile.info.platform,
    },
    entryModule: 'pyodide.mjs',
    core: coreManifest,
    packages: packageManifest,
    totals,
  };

  const serializedManifest = `${JSON.stringify(manifest, null, 2)}\n`;
  if (MODE === 'check') {
    const current = await readFile(MANIFEST_FILE, 'utf8').catch(() => null);
    if (current !== serializedManifest) {
      warn('manifest.json отсутствует или устарел (это нормально для --check после правок скрипта).');
    }
  } else {
    await writeFileAtomic(MANIFEST_FILE, serializedManifest);
  }
  log(`  • manifest.json ${formatBytes(Buffer.byteLength(serializedManifest))} записан`);

  // --- Итоги ---------------------------------------------------------------
  log('\n=== Итог ===');
  log(`Ядро Pyodide:   ${formatBytes(totals.coreBytes)}`);
  for (const file of coreManifest) log(`  - ${file.fileName}: ${formatBytes(file.bytes)}`);
  log(`Python-пакеты:  ${formatBytes(totals.packageBytes)}`);
  for (const file of packageManifest) {
    log(`  - ${file.fileName}: ${formatBytes(file.bytes)} (пакет ${file.name}@${file.version})`);
  }
  log(`ИТОГО:          ${formatBytes(totals.totalBytes)} в ${manifest.totals.fileCount} файлах`);
  log(`Время подготовки: ${((Date.now() - startedAt) / 1000).toFixed(1)} с`);
  log('');
  log('Готово. Во время работы приложения Pyodide/NumPy/SciPy загружаются только из public/pyodide/.');
  log('На GitHub Pages: сайт ≤ 1 ГБ, отдельный файл ≤ 100 МБ — текущий объём укладывается с запасом.');
  log('Подробности и кэширование в CI: docs/deployment.md.');
}

function describePackage(item) {
  return {
    role: 'python-package',
    name: item.name,
    version: item.entry.version,
    fileName: item.fileName,
    packageType: item.entry.package_type,
    sha256: item.sha256,
    url: item.url,
    depends: item.entry.depends ?? [],
  };
}

main().catch((error) => {
  if (error instanceof VendorError) {
    process.stderr.write(`\n[ошибка] ${error.message}\n`);
  } else {
    process.stderr.write(`\n[ошибка] Непредвиденный сбой подготовки Pyodide:\n${error?.stack ?? String(error)}\n`);
  }
  process.exitCode = 1;
});
