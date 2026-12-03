#!/usr/bin/env node
/**
 * Копирует готовый UMD-бандл Plotly в public/vendor/.
 *
 * Plotly.js — крупная библиотека (~4,5 МБ). Вместо бандлинга через Rollup (который
 * выбрасывает содержимое UMD-модуля) файл публикуется как обычный статический ресурс
 * и подключается тегом <script>. Это надёжно, работает офлайн и не раздувает основной
 * чанк приложения.
 *
 * Запускается автоматически перед `pnpm dev` и `pnpm build`.
 */

import { copyFileSync, existsSync, mkdirSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const source = resolve(projectRoot, 'node_modules/plotly.js-dist-min/plotly.min.js');
const targetDirectory = resolve(projectRoot, 'public/vendor');
const target = resolve(targetDirectory, 'plotly.min.js');

if (!existsSync(source)) {
  console.error(
    'Не найден node_modules/plotly.js-dist-min/plotly.min.js. Выполните `pnpm install` перед сборкой.',
  );
  process.exit(1);
}

mkdirSync(targetDirectory, { recursive: true });
copyFileSync(source, target);
const size = statSync(target).size;
console.log(`Plotly скопирован: public/vendor/plotly.min.js (${(size / 1024 / 1024).toFixed(1)} МБ)`);
