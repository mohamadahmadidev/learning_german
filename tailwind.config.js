/** @type {import('tailwindcss').Config} */
export default {
  content: ['./public/index.html', './public/js/**/*.js'],
  darkMode: 'class',
  theme: {
    extend: {
      screens: {
        // Narrow phones hide the wordmark next to the logo badge.
        xs: '420px',
      },
      fontFamily: {
        sans: ['Inter', 'Vazirmatn', 'system-ui', '-apple-system', 'Segoe UI', 'sans-serif'],
        fa: ['Vazirmatn', 'Inter', 'system-ui', 'sans-serif'],
      },
      colors: {
        // Single accent colour, tuned for AA contrast on both themes.
        brand: {
          50: '#eef4ff',
          100: '#dbe6ff',
          200: '#bed2ff',
          300: '#92b3ff',
          400: '#5f88fb',
          500: '#3b63f6',
          600: '#2544eb',
          700: '#1d33d8',
          800: '#1e2dae',
          900: '#1e2d89',
          950: '#171d54',
        },
        ink: {
          50: '#f7f8fa',
          100: '#eef0f4',
          200: '#dde1e9',
          300: '#c0c7d4',
          400: '#8e98ab',
          500: '#6b7689',
          600: '#525c6e',
          700: '#414959',
          800: '#272d3a',
          900: '#1a1f29',
          950: '#11141b',
        },
      },
      boxShadow: {
        card: '0 1px 2px rgba(16, 24, 40, 0.04), 0 12px 32px -12px rgba(16, 24, 40, 0.18)',
        'card-lg': '0 2px 4px rgba(16, 24, 40, 0.05), 0 28px 60px -20px rgba(16, 24, 40, 0.28)',
      },
      borderRadius: {
        '4xl': '2rem',
      },
      keyframes: {
        'fade-in': {
          from: { opacity: '0', transform: 'translateY(6px)' },
          to: { opacity: '1', transform: 'none' },
        },
        'pop-in': {
          '0%': { opacity: '0', transform: 'scale(0.8)' },
          '60%': { opacity: '1', transform: 'scale(1.08)' },
          '100%': { opacity: '1', transform: 'scale(1)' },
        },
        'check-draw': {
          from: { strokeDashoffset: '24' },
          to: { strokeDashoffset: '0' },
        },
        confetti: {
          '0%': { opacity: '1', transform: 'translate3d(0,0,0) rotate(0deg)' },
          '100%': { opacity: '0', transform: 'translate3d(var(--dx), var(--dy), 0) rotate(var(--dr))' },
        },
        shimmer: {
          '100%': { transform: 'translateX(100%)' },
        },
      },
      animation: {
        'fade-in': 'fade-in 0.25s ease-out both',
        'pop-in': 'pop-in 0.3s ease-out both',
        'check-draw': 'check-draw 0.35s ease-out both',
        confetti: 'confetti 1s ease-out forwards',
      },
    },
  },
  plugins: [],
};
