/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./src/**/*.{html,js,ts,jsx,tsx}'],
  corePlugins: {
    preflight: false
  },
  theme: {
    extend: {
      colors: {
        // v7.2 Apple Porcelain Light · 极净浅色瓷釉 × 球场翡翠体系
        brand: {
          50: '#ECFDF5',
          100: '#D1FAE5',
          200: '#A7F3D0',
          400: '#34D399',
          500: '#10B96B',
          600: '#059669',
          700: '#047857',
          800: '#065F46',
          900: '#064E3B'
        },
        court: {
          bg: '#F3F4F6',
          surface: '#FFFFFF',
          soft: '#F1F2F5',
          mint: '#ECFDF5',
          ink: '#111315',
          body: '#374151',
          secondary: '#4B5563',
          muted: '#6B7280',
          placeholder: '#9CA3AF',
          line: '#E5E7EB'
        },
        accent: {
          gold: '#D97706',
          amber: '#F59E0B',
          blue: '#2563EB',
          blueSoft: '#EFF6FF',
          rose: '#E11D48',
          roseSoft: '#FFF1F2'
        }
      },
      borderRadius: {
        hero: '26px',
        card: '22px',
        control: '14px'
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
