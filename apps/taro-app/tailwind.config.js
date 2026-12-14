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
          50: '#ECFDF5',
          100: '#D1FAE5',
          500: '#10B981',
          600: '#059669',
          700: '#047857'
        },
        court: {
          bg: '#F3F6F8',
          surface: '#FFFFFF',
          ink: '#0F172A',
          muted: '#64748B',
          line: '#E2E8F0'
        },
        accent: {
          blue: '#3B82F6',
          amber: '#F59E0B',
          rose: '#EC4899'
        }
      },
      borderRadius: {
        hero: '24px',
        card: '16px'
      }
    }
  },
  plugins: []
};
