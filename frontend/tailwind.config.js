/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'],
        mono: ['ui-monospace', 'SFMono-Regular', 'Menlo', 'Monaco', 'Consolas', 'monospace'],
      },
      colors: {
        brand: {
          50:  '#f0f4f8',
          100: '#dce4ef',
          500: '#2E4A73',
          600: '#1B2340',
          700: '#131928',
        },
        accent: {
          500: '#1C9B72',
          600: '#17845f',
        },
      },
    },
  },
  plugins: [],
};
