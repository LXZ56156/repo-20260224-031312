/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./src/**/*.{html,js,ts,jsx,tsx}'],
  corePlugins: {
    preflight: false
  },
  theme: {
    extend: {
      colors: {
        // 严格承袭 main (6.1.2-702625a) 轻专业赛事中控台 · 赛事玉绿体系
        brand: {
          50: '#F1FCF5',
          100: '#DDF7E8',
          200: '#B5EED0',
          500: '#18B368',
          600: '#0E8F55',
          700: '#0A6F43',
          800: '#085836',
          900: '#06442B'
        },
        court: {
          bg: '#F3F6F8',
          surface: '#FFFFFF',
          soft: '#F7FAFC',
          mint: '#F7FBF8',
          ink: '#0F172A',
          body: '#334155',
          muted: '#64748B',
          line: '#E2E8F0'
        },
        accent: {
          gold: '#D97706',
          amber: '#F59E0B',
          blue: '#4F7BFF',
          blueSoft: '#EAF0FF',
          lime: '#B7F36B',
          rose: '#E11D48'
        }
      },
      borderRadius: {
        hero: '20px',
        card: '16px',
        control: '12px'
      },
      boxShadow: {
        card: '0 4px 14px rgba(15, 23, 42, 0.045), 0 1px 4px rgba(15, 23, 42, 0.025)',
        elevated: '0 8px 24px rgba(24, 179, 104, 0.14), 0 2px 6px rgba(15, 23, 42, 0.04)',
        jade: '0 6px 18px rgba(24, 179, 104, 0.22)',
        sticky: '0 -4px 18px rgba(15, 23, 42, 0.06)'
      }
    }
  },
  plugins: []
};
