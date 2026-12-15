/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./src/**/*.{html,js,ts,jsx,tsx}'],
  corePlugins: {
    preflight: false
  },
  theme: {
    extend: {
      colors: {
        brand: {
          50: '#E8F5F0',
          100: '#C5E8DC',
          200: '#93D6BF',
          500: '#149B7A',
          600: '#0E7C61',
          700: '#0B5D4B',
          800: '#094A3C',
          900: '#073B30'
        },
        court: {
          bg: '#F5F6F3',
          surface: '#FFFFFF',
          soft: '#F0F2EE',
          ink: '#0E1726',
          muted: '#5A6577',
          line: '#E4E7E2'
        },
        accent: {
          gold: '#D97706',
          amber: '#F59E0B',
          blue: '#2563EB',
          rose: '#E11D48'
        }
      },
      borderRadius: {
        hero: '22px',
        card: '16px',
        control: '12px'
      },
      boxShadow: {
        card: '0 2px 10px rgba(14, 23, 38, 0.04)',
        elevated: '0 10px 28px rgba(7, 59, 48, 0.12)',
        sticky: '0 -6px 20px rgba(14, 23, 38, 0.06)'
      }
    }
  },
  plugins: []
};
