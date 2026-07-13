/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'],
        mono: ['ui-monospace', 'SFMono-Regular', 'Menlo', 'Monaco', 'Consolas', 'monospace'],
      },
      colors: {
        /* Premium palette — inspired by Ignitek logo geometry, not a 1:1 copy */
        brand: {
          50:  '#f0f6fc',
          100: '#dceaf7',
          200: '#b8d4ef',
          300: '#8fb8e3',
          400: '#6a9ad4',
          500: '#4a7cbc',
          600: '#3a649f',
          700: '#2d4f7f',
          800: '#223c63',
          900: '#182a47',
          950: '#0f1a2e',
        },
        accent: {
          50:  '#ecfdf5',
          100: '#d1fae5',
          400: '#4ade94',
          500: '#24c97a',
          600: '#1aad62',
          700: '#158a4f',
        },
      },
      backgroundImage: {
        'brand-gradient': 'linear-gradient(145deg, #4a7cbc 0%, #2d4f7f 45%, #182a47 100%)',
        'brand-gradient-soft': 'linear-gradient(135deg, #f0f6fc 0%, #e8f1fa 50%, #f4f8fc 100%)',
        'accent-gradient': 'linear-gradient(135deg, #24c97a 0%, #1aad62 100%)',
        'shell-gradient': 'linear-gradient(160deg, #eef4fb 0%, #e4edf7 35%, #f5f8fc 100%)',
        'shell-gradient-dark': 'linear-gradient(160deg, #0f1a2e 0%, #151d30 40%, #182a47 100%)',
      },
      boxShadow: {
        card: '0 1px 2px rgb(24 42 71 / 0.04), 0 4px 16px rgb(24 42 71 / 0.06)',
        'card-hover': '0 4px 8px rgb(24 42 71 / 0.06), 0 12px 28px rgb(24 42 71 / 0.1)',
        sidebar: '0 8px 32px rgb(15 26 46 / 0.28)',
        glow: '0 0 0 1px rgb(74 124 188 / 0.15), 0 8px 24px rgb(24 42 71 / 0.12)',
        'accent-glow': '0 0 20px rgb(36 201 122 / 0.35)',
      },
    },
  },
  plugins: [],
};
