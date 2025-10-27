/**** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    './index.html',
    './src/**/*.{ts,tsx}'
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"SF Pro Rounded"', '"Inter"', 'ui-sans-serif', 'system-ui', 'Segoe UI', 'Roboto', 'Helvetica Neue', 'Arial', 'Noto Sans', 'Apple Color Emoji', 'Segoe UI Emoji', 'sans-serif'],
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
        surface: {
          50: '#f7faff',
          100: '#ecf2ff',
          200: '#dde7ff',
          300: '#cad9ff',
          400: '#a9c2ff',
          500: '#86a6ff',
          600: '#6a8aff',
          700: '#4f6aea',
          800: '#3f55c0',
          900: '#2e3e92',
        },
      },
      boxShadow: {
        card: '0 1px 2px rgba(15,23,42,0.06), 0 8px 24px rgba(2,6,23,0.04)',
        glass: '0 32px 60px -35px rgba(15,23,42,0.55), inset 0 1px 0 rgba(255,255,255,0.45), inset 0 0 0 0.5px rgba(255,255,255,0.12)',
        glow: '0 0 0 1px rgba(255,255,255,0.12), 0 18px 40px -25px rgba(59,130,246,0.55)'
      },
      keyframes: {
        fade: { '0%': { opacity: 0, transform: 'translateY(4px)' }, '100%': { opacity: 1, transform: 'translateY(0)' } },
        pop: { '0%': { opacity: 0, transform: 'scale(0.96)' }, '100%': { opacity: 1, transform: 'scale(1)' } },
        floaty: {
          '0%': { transform: 'translate3d(0, 0, 0) scale(1)' },
          '50%': { transform: 'translate3d(0, -6px, 0) scale(1.01)' },
          '100%': { transform: 'translate3d(0, 0, 0) scale(1)' },
        },
        shimmer: {
          '0%': { opacity: 0.35 },
          '50%': { opacity: 0.65 },
          '100%': { opacity: 0.35 },
        },
      },
      animation: {
        fade: 'fade .22s ease-out both',
        pop: 'pop .18s ease-out both',
        floaty: 'floaty 8s ease-in-out infinite',
        shimmer: 'shimmer 5s ease-in-out infinite',
      },
      backgroundImage: {
        'radial-fade': 'radial-gradient(1200px 600px at 50% -10%, rgba(16,185,129,0.08), transparent 60%)',
        'liquid-canvas': 'radial-gradient(1400px 900px at 2% -10%, rgba(56,189,248,0.35), transparent 55%), radial-gradient(1200px 700px at 95% -5%, rgba(16,185,129,0.38), transparent 60%), linear-gradient(180deg, rgba(15,23,42,0.95), rgba(15,23,42,0.78))',
      },
      backdropBlur: {
        radiant: '28px',
      },
      transitionTimingFunction: {
        liquid: 'cubic-bezier(0.33, 1, 0.68, 1)',
      },
    },
  },
  plugins: [],
};
