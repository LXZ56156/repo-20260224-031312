/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./src/**/*.{html,js,ts,jsx,tsx}'],
  corePlugins: {
    preflight: false
  },
  theme: {
    extend: {
      colors: {
        // Apple HIG iOS 18 极简赛事体系 · 翡翠绿主色
        brand: {
          50: '#ECFDF3',
          100: '#D1FAE5',
          200: '#A7F3D0',
          500: '#10B96B',
          600: '#059656',
          700: '#047844',
          800: '#065F38',
          900: '#064E2F'
        },
        court: {
          bg: '#F2F2F7',
          surface: '#FFFFFF',
          soft: '#F2F2F7',
          mint: '#F2FBF6',
          ink: '#1C1C1E',
          body: '#3A3A3C',
          muted: '#8E8E93',
          line: '#E5E5EA'
        },
        accent: {
          gold: '#D97706',
          amber: '#FF9500',
          blue: '#007AFF',
          blueSoft: '#EBF5FF',
          lime: '#34C759',
          rose: '#FF3B30'
        }
      },
      borderRadius: {
        hero: '24px',
        card: '18px',
        control: '12px'
      },
      boxShadow: {
        card: '0 2px 12px rgba(0, 0, 0, 0.038), 0 0 1px rgba(0, 0, 0, 0.04)',
        elevated: '0 8px 28px rgba(0, 0, 0, 0.065), 0 0 1px rgba(16, 185, 107, 0.22)',
        jade: '0 6px 18px rgba(16, 185, 107, 0.24)',
        sticky: '0 -1px 0 rgba(0, 0, 0, 0.06), 0 -8px 24px rgba(0, 0, 0, 0.04)'
      }
    }
  },
  plugins: []
};
