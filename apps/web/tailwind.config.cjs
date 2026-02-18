/**** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    './index.html',
    './src/**/*.{ts,tsx}'
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Ubuntu', 'ui-sans-serif', 'system-ui', 'Segoe UI', 'Roboto', 'Helvetica Neue', 'Arial', 'Noto Sans', 'Apple Color Emoji', 'Segoe UI Emoji', 'sans-serif'],
      },
      colors: {
        brand: {
          50: '#edfff8',
          100: '#c6fee9',
          200: '#8dfcd6',
          300: '#4ff3c3',
          400: '#1ee2b0',
          500: '#06c89a',
          600: '#04a581',
          700: '#067f67',
          800: '#075f50',
          900: '#064e42',
        },
      },
      boxShadow: {
        card: '0 1px 2px rgba(15,23,42,0.06), 0 8px 24px rgba(2,6,23,0.04)'
      },
      keyframes: {
        fade: { '0%': { opacity: 0, transform: 'translateY(4px)' }, '100%': { opacity: 1, transform: 'translateY(0)' } },
        pop: { '0%': { opacity: 0, transform: 'scale(0.96)' }, '100%': { opacity: 1, transform: 'scale(1)' } },
      },
      animation: {
        fade: 'fade .22s ease-out both',
        pop: 'pop .18s ease-out both',
      },
      backgroundImage: {
        'radial-fade': 'radial-gradient(1200px 600px at 50% -10%, rgba(16,185,129,0.08), transparent 60%)',
      }
    },
  },
  plugins: [],
};
