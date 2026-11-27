/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        brand: {
          50: '#edfaf4',
          100: '#d5f2e4',
          200: '#ade5c9',
          300: '#7ad0a8',
          400: '#45b586',
          500: '#22996d',
          600: '#137c59',
          700: '#0f6549',
          800: '#10503b',
          900: '#0e4232',
        },
        ink: {
          50: '#f6f8f7',
          100: '#e9eeeb',
          200: '#d5ded9',
          300: '#b3c1ba',
          400: '#879990',
          500: '#64776e',
          600: '#4d5f57',
          700: '#394a43',
          800: '#28362f',
          900: '#18231e',
          950: '#0d1511',
        },
        canvas: '#f3f7f5',
        surface: {
          DEFAULT: '#ffffff',
          muted: '#f8faf9',
          sunken: '#eef3f0',
        },
        line: {
          DEFAULT: '#e3ebe6',
          strong: '#cad8d0',
        },
        success: {
          50: '#ecfdf3',
          100: '#d1fadf',
          500: '#12a150',
          600: '#087a3d',
          700: '#075f33',
        },
        warning: {
          50: '#fffbeb',
          100: '#fef0c1',
          500: '#e9a406',
          600: '#b87b04',
          700: '#8a5b03',
        },
        danger: {
          50: '#fff1f2',
          100: '#ffdfe3',
          500: '#e5485d',
          600: '#c32b43',
          700: '#9e2035',
        },
        info: {
          50: '#eff8ff',
          100: '#d9ecff',
          500: '#3287d8',
          600: '#1f6aad',
          700: '#1a5387',
        },
      },
      fontFamily: {
        sans: ['Inter', 'ui-sans-serif', 'system-ui', 'Segoe UI', 'sans-serif'],
        urdu: ['Noto Nastaliq Urdu', 'Jameel Noori Nastaleeq', 'serif'],
      },
      fontSize: {
        display: ['2.5rem', { lineHeight: '1.1', letterSpacing: '-0.03em' }],
        page: ['1.75rem', { lineHeight: '1.2', letterSpacing: '-0.025em' }],
        section: ['1.125rem', { lineHeight: '1.35', letterSpacing: '-0.01em' }],
        caption: ['0.75rem', { lineHeight: '1.4' }],
      },
      boxShadow: {
        card: '0 1px 2px rgba(13,21,17,.04), 0 10px 30px -18px rgba(13,21,17,.28)',
        cardHover: '0 2px 4px rgba(13,21,17,.04), 0 18px 38px -20px rgba(13,21,17,.35)',
        dialog: '0 32px 90px -32px rgba(13,21,17,.55)',
        focus: '0 0 0 3px rgba(34,153,109,.18)',
      },
      borderRadius: {
        xl: '0.75rem',
        '2xl': '1rem',
        '3xl': '1.35rem',
      },
      keyframes: {
        'fade-in': { from: { opacity: '0' }, to: { opacity: '1' } },
        'slide-up': {
          from: { opacity: '0', transform: 'translateY(10px)' },
          to: { opacity: '1', transform: 'translateY(0)' },
        },
        'dialog-in': {
          from: { opacity: '0', transform: 'translateY(14px) scale(.985)' },
          to: { opacity: '1', transform: 'translateY(0) scale(1)' },
        },
      },
      animation: {
        'fade-in': 'fade-in .18s ease-out both',
        'slide-up': 'slide-up .26s cubic-bezier(.22,1,.36,1) both',
        'dialog-in': 'dialog-in .22s cubic-bezier(.22,1,.36,1) both',
      },
    },
  },
  plugins: [],
};
