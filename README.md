# Моделирование характеристик эффективности ПО хранилищ данных

Клиентское (полностью браузерное) веб-приложение для моделирования 14 характеристик
эффективности программного обеспечения хранилищ данных методом системной динамики.

Стек: React 18 + TypeScript + Vite + Tailwind CSS + Plotly.js + Pyodide (Python 3.12, NumPy, SciPy).

Всё вычисление выполняется в браузере пользователя в Web Worker через Pyodide. Отдельного
backend, баз данных и внешних API нет. Публикация — GitHub Pages.

## Документация

- `docs/model_reference.md` — реестр математической модели: восстановленные уравнения,
  переменные, возмущения и **реестр отсутствующих в источнике данных**.
- `docs/architecture.md` — архитектура приложения.
- `docs/mathematical_validation.md` — что подтверждено, что реализовано, что проверено.
- `docs/deployment.md` — публикация на GitHub Pages и подготовка локального Pyodide.

## Быстрый старт

```bash
pnpm install
pnpm prepare:pyodide   # однократная локальная выгрузка Pyodide/NumPy/SciPy в public/pyodide
pnpm dev
```

## Сборка и тесты

```bash
pnpm typecheck     # строгая проверка TypeScript
pnpm test          # Vitest + React Testing Library
pnpm build         # production-сборка в dist/
pnpm preview       # локальный просмотр production-сборки
```

## Лицензия

Учебный проект.
