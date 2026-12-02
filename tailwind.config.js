/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'Segoe UI', 'system-ui', 'sans-serif'],
        mono: ['JetBrains Mono', 'Consolas', 'monospace'],
      },
      colors: {
        surface: {
          DEFAULT: '#ffffff',
          muted: '#f5f7fa',
          subtle: '#eef2f7',
          border: '#dde5ee',
        },
        ink: {
          DEFAULT: '#14213d',
          muted: '#5a6a85',
          faint: '#8b99ae',
        },
        accent: {
          DEFAULT: '#1f5fa8',
          hover: '#174a84',
          soft: '#e8f0fa',
        },
        ok: '#137a4b',
        warn: '#a86800',
        danger: '#b42318',
      },
      boxShadow: {
        card: '0 1px 2px rgba(20, 33, 61, 0.06), 0 4px 16px rgba(20, 33, 61, 0.06)',
      },
      borderRadius: {
        card: '14px',
      },
    },
  },
  plugins: [],
};
