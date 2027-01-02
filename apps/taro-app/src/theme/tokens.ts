/**
 * 羽球轮转助手 v7.2 单源视觉 Token（纯 TS 常量，零 @tarojs/taro 依赖）
 * 与 tailwind.config.js 及 docs/DESIGN_SYSTEM.md 一一对应，供图标色、弹窗 confirmColor、placeholderStyle 与离屏 Canvas 战报共用。
 */
export const COLORS = {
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
    soft: '#F1F2F5',
    surface: '#FFFFFF',
    mint: '#ECFDF5',
    heroEnd: '#FAFDFB',
    ink: '#111315',
    body: '#374151',
    secondary: '#4B5563',
    muted: '#6B7280',
    placeholder: '#9CA3AF',
    line: '#E5E7EB'
  },
  accent: {
    blue: '#2563EB',
    blueSoft: '#EFF6FF',
    rose: '#E11D48',
    roseSoft: '#FFF1F2',
    amber: '#F59E0B',
    gold: '#D97706'
  },
  system: {
    island: '#0B0D10'
  }
} as const;

export const PLACEHOLDER_STYLE = 'color:#9CA3AF;font-weight:400;';
