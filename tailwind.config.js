/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    screens: {
      xs: '360px',
      sm: '640px',
      md: '768px',
      lg: '1024px',
      xl: '1280px',
      '2xl': '1440px',
    },
    extend: {
      colors: {
        brand: {
          deep: '#123C35',
          DEFAULT: '#1C6B57',
          teal: '#18A999',
          tealDark: '#0F7A6E',
          mint: '#E3F4EF',
        },
        surface: {
          bg: '#F6F8F7',
          card: '#FFFFFF',
          line: '#DCE5E1',
        },
        ink: {
          DEFAULT: '#172B26',
          muted: '#6B7C75',
          soft: '#4F625B',
        },
        danger: {
          DEFAULT: '#C62828',
          soft: '#FDECEC',
        },
        warn: {
          DEFAULT: '#B45309',
          bright: '#F59E0B',
          soft: '#FEF3C7',
        },
        ok: {
          DEFAULT: '#15803D',
          bright: '#22C55E',
          soft: '#DCFCE7',
        },
      },
      fontFamily: {
        sans: ['"Inter Variable"', 'Inter', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'],
      },
      borderRadius: {
        xl: '0.875rem',
        '2xl': '1.125rem',
      },
      boxShadow: {
        card: '0 1px 2px rgba(18,60,53,0.06), 0 4px 16px rgba(18,60,53,0.06)',
        lift: '0 8px 28px rgba(18,60,53,0.14)',
      },
      minHeight: {
        touch: '44px',
      },
      minWidth: {
        touch: '44px',
      },
    },
  },
  plugins: [],
};
