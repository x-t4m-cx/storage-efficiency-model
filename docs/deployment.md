# Публикация на GitHub Pages

Приложение — полностью статическое. После сборки это набор файлов в `dist/`; сервер не нужен,
все вычисления выполняются в браузере (Pyodide + NumPy + SciPy в Web Worker).

> **Коротко:** запушьте репозиторий на GitHub, включите Pages с источником «GitHub Actions»,
> дождитесь workflow `Deploy to GitHub Pages`. Приложение откроется по адресу
> `https://USERNAME.github.io/REPOSITORY/`.

---

## 1. Требования

* Node.js 20+ и pnpm 9+ (локально). В CI версии задаются в workflow.
* Репозиторий на GitHub.
* Никаких серверов, баз данных и платных сервисов.

## 2. Создание репозитория и загрузка кода

```bash
git init
git add .
git commit -m "Моделирование характеристик эффективности ПО хранилищ данных"
git branch -M main
git remote add origin https://github.com/USERNAME/REPOSITORY.git
git push -u origin main
```

> Каталог `public/pyodide/` намеренно исключён из git (`.gitignore`): это ~35 МБ бинарных
> файлов, которые воспроизводятся скриптом. В CI они скачиваются на этапе сборки
> (см. §4). Если требуется полностью автономный от сети репозиторий — уберите
> `public/pyodide/` из `.gitignore` и закоммитьте файлы (ограничения GitHub: файл ≤ 100 МБ,
> сайт ≤ 1 ГБ; наш комплект ~35 МБ).

## 3. Включение GitHub Pages

1. Репозиторий → **Settings** → **Pages**.
2. **Build and deployment** → **Source**: `GitHub Actions`.
3. Ничего больше настраивать не нужно — workflow `.github/workflows/deploy.yml` уже в проекте.

## 4. Что делает workflow

`.github/workflows/deploy.yml` запускается при push в `main` (и вручную — **Run workflow**):

1. Checkout, Node.js 20, pnpm 9.
2. `pnpm install`.
3. `pnpm prepare:pyodide` — **скачивает** локальные файлы Pyodide/NumPy/SciPy из
   зафиксированного источника (`cdn.jsdelivr.net/pyodide/v0.27.8/full/`) с проверкой sha256
   по `pyodide-lock.json`.
4. `pnpm typecheck` — строгая проверка TypeScript.
5. `pnpm test` — Vitest + React Testing Library.
6. `python3 -m unittest` — тесты математической модели (Python).
7. `pnpm build` — production-сборка; `base` берётся из `GITHUB_REPOSITORY`, поэтому пути
   автоматически становятся `/REPOSITORY/assets/...`.
8. Проверка комплектности `dist/` (наличие `pyodide.mjs`, `pyodide.asm.wasm`,
   `python_stdlib.zip`, wheel-файлов `numpy`/`scipy`).
9. `upload-pages-artifact` + `deploy-pages`.

Сеть используется **только на шагах 2–3 (сборка)**. В собранном приложении обращений к
внешним серверам нет: это проверяется автоматически (см. §7).

## 5. Базовый URL (`base`)

`vite.config.ts`:

```ts
const repository = process.env.GITHUB_REPOSITORY?.split('/')[1];
const base = process.env.VITE_BASE ?? (repository ? `/${repository}/` : '/');
```

* В GitHub Actions `GITHUB_REPOSITORY = owner/repo`, поэтому `base = /repo/` — корректно для
  `https://USERNAME.github.io/REPOSITORY/`.
* Локально `base = /` (приложение доступно по `http://localhost:5173/`).
* Принудительно задать базу: `VITE_BASE=/my-prefix/ pnpm build`.
* Абсолютных путей вида `/assets/...` в исходниках нет — их подставляет Vite с учётом `base`.
  В `index.html` иконка подключена относительным путём `./favicon.svg`.

Маршрутизация — `HashRouter`, поэтому прямые ссылки и обновление страницы на вложенном
адресе (`.../REPOSITORY/#/state`) работают без серверных правил и файла `404.html`.

## 6. Локальная сборка и просмотр

```bash
pnpm install
pnpm prepare:pyodide     # один раз: выгружает Pyodide/NumPy/SciPy в public/pyodide
pnpm build               # tsc --noEmit && vite build
pnpm preview             # http://localhost:4173/
```

Проверка сборки с базовым путём, как на GitHub Pages:

```bash
VITE_BASE=/storage-efficiency-model/ pnpm build
VITE_BASE=/storage-efficiency-model/ pnpm preview
# открыть http://localhost:4173/storage-efficiency-model/
```

## 7. Проверка опубликованной версии

Автоматическая проверка в реальном браузере (Chrome, DevTools Protocol):

```bash
pnpm preview                                     # в отдельном терминале
node scripts/verify-app.mjs --url http://localhost:4173/
```

Скрипт проверяет: заголовок и рендер React, отсутствие запросов к внешним серверам,
загрузку Pyodide/NumPy/SciPy из локального каталога, установку Python-модели в воркере,
запуск моделирования, наличие пяти контрольных точек с конечными значениями, сохранение
вложенного URL после перезагрузки и доступность IndexedDB. Код возврата 0 — всё в порядке.

Ручной чек-лист после публикации:

- [ ] `https://USERNAME.github.io/REPOSITORY/` открывается, интерфейс на русском;
- [ ] индикатор ядра доходит до «Вычислительное ядро готово: Python 3.12.7, NumPy 2.0.2, SciPy 1.14.1»;
- [ ] вкладка «Параметры модели» → «Запустить моделирование» даёт результат;
- [ ] «Состояние системы» показывает 5 контрольных точек;
- [ ] «Графики» строятся, кнопка сохранения PNG работает;
- [ ] F5 на `#/state` не приводит к 404;
- [ ] экспорт CSV/JSON/HTML скачивает файлы;
- [ ] после перезагрузки страницы сохранённые реализации на месте (IndexedDB);
- [ ] в DevTools → Network нет запросов к `cdn.jsdelivr.net`, `unpkg`, `pypi.org` и т.п.

## 8. Размер и производительность

| Компонент | Размер |
|---|---|
| Ядро Pyodide (`pyodide.asm.wasm` + `python_stdlib.zip` + js) | ≈ 13,7 МБ |
| `numpy` (wheel) | ≈ 3,0 МБ |
| `scipy` (wheel) | ≈ 13,5 МБ |
| `openblas` (zip) | ≈ 6,1 МБ |
| Plotly (`vendor/plotly.min.js`) | ≈ 4,3 МБ |
| JS/CSS приложения | ≈ 0,3 МБ |
| **Итого `dist/`** | **≈ 39,5 МБ** |

Ограничения GitHub Pages: **1 ГБ** на сайт, **100 МБ** на файл — запас большой.
Первая загрузка «холодная» (≈35 МБ бинарных файлов), далее браузерный кэш; интерфейс
показывает прогресс по этапам, Pyodide и пакеты загружаются **один раз** за сессию и
переиспользуются между расчётами и вкладками.

Если размер станет проблемой — варианты без стороннего хостинга: (1) отказаться от SciPy в
пользу встроенного решателя (уже реализован как резервный, `python/model/solver.py`);
(2) уменьшить набор пакетов; (3) раздавать `public/pyodide` отдельным GitHub Release-ассетом
(остаётся в пределах GitHub).

## 9. Диагностика

| Симптом | Причина / решение |
|---|---|
| Пустая страница, 404 на `/assets/...` | неверный `base`. Соберите с `GITHUB_REPOSITORY` (CI) или `VITE_BASE=/REPOSITORY/`. |
| «Не удалось загрузить локальные файлы Pyodide» | не выполнен `pnpm prepare:pyodide` либо каталог `public/pyodide/` не попал в `dist/`. Проверьте `dist/pyodide/pyodide.mjs`. |
| «Python-исходники не найдены в сборке» | каталог `python/` отсутствовал на момент сборки; пересоберите. |
| Ядро грузится очень долго | холодный кэш, ~35 МБ. Прогресс отображается на главной панели. |
| Ошибка `spawn EPERM` при локальной сборке | ограничения песочницы/антивируса на дочерние процессы esbuild; запустите сборку в обычном терминале. |
| `describe_model() takes 0 positional arguments` | устаревшая сборка воркера; пересоберите `pnpm build`. |
