import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath, URL } from 'node:url';

/**
 * Базовый URL приложения.
 *
 * На GitHub Pages приложение публикуется по адресу https://USERNAME.github.io/REPOSITORY/,
 * поэтому `base` обязан совпадать с именем репозитория. Имя передаётся через переменную
 * окружения GITHUB_REPOSITORY (значение вида "owner/repo") во время сборки в GitHub Actions,
 * локально подставляется имя репозитория по умолчанию.
 */
const repository = process.env.GITHUB_REPOSITORY?.split('/')[1];
const base = process.env.VITE_BASE ?? (repository ? `/${repository}/` : '/');

export default defineConfig({
  base,
  plugins: [react()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  // Python-исходники лежат в ./python и подключаются в воркер как ?raw — они вне src,
  // поэтому Vite должен разрешать чтение из корня проекта.
  server: {
    fs: { allow: ['.'] },
    port: 5173,
  },
  worker: {
    format: 'es',
  },
  build: {
    target: 'es2022',
    outDir: 'dist',
    emptyOutDir: true,
    chunkSizeWarningLimit: 4096,
    rollupOptions: {
      output: {
        manualChunks: {
          plotly: ['plotly.js-dist-min', 'react-plotly.js'],
          react: ['react', 'react-dom', 'react-router-dom'],
        },
      },
    },
  },
  optimizeDeps: {
    exclude: ['pyodide'],
  },
});
