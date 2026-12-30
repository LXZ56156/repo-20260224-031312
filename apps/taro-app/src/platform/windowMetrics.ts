import Taro from '@tarojs/taro';

export interface SafeWindowMetrics {
  statusBarHeight: number;
  windowWidth: number;
  windowHeight: number;
  navBarHeight: number;
  totalTopHeight: number;
  rightSafePadding: number;
}

const FALLBACK_METRICS: SafeWindowMetrics = {
  statusBarHeight: 44,
  windowWidth: 390,
  windowHeight: 844,
  navBarHeight: 44,
  totalTopHeight: 88,
  rightSafePadding: 100
};

/**
 * 跨端安全窗口与导航栏胶囊尺寸获取：
 * 仅使用 Taro.getWindowInfo 与 Taro.getMenuButtonBoundingClientRect，
 * 避免依赖微信已废弃接口，异常时自动回退安全默认值。
 */
export function getSafeWindowMetrics(): SafeWindowMetrics {
  if (process.env.TARO_ENV === 'h5') {
    const windowWidth =
      typeof window !== 'undefined' && Number.isFinite(window.innerWidth) && window.innerWidth > 0
        ? window.innerWidth
        : FALLBACK_METRICS.windowWidth;
    const windowHeight =
      typeof window !== 'undefined' && Number.isFinite(window.innerHeight) && window.innerHeight > 0
        ? window.innerHeight
        : FALLBACK_METRICS.windowHeight;
    return {
      statusBarHeight: 54,
      windowWidth,
      windowHeight,
      navBarHeight: 46,
      totalTopHeight: 100,
      rightSafePadding: 0
    };
  }

  try {
    const win =
      typeof Taro.getWindowInfo === 'function' ? Taro.getWindowInfo() : null;
    const rawStatusBarHeight =
      typeof win?.statusBarHeight === 'number' && Number.isFinite(win.statusBarHeight) && win.statusBarHeight >= 0
        ? Math.round(win.statusBarHeight)
        : FALLBACK_METRICS.statusBarHeight;
    const windowWidth =
      typeof win?.windowWidth === 'number' && Number.isFinite(win.windowWidth) && win.windowWidth > 0
        ? Math.round(win.windowWidth)
        : FALLBACK_METRICS.windowWidth;
    const windowHeight =
      typeof win?.windowHeight === 'number' && Number.isFinite(win.windowHeight) && win.windowHeight > 0
        ? Math.round(win.windowHeight)
        : FALLBACK_METRICS.windowHeight;

    const menu =
      typeof Taro.getMenuButtonBoundingClientRect === 'function'
        ? Taro.getMenuButtonBoundingClientRect()
        : null;

    if (
      menu &&
      typeof menu.height === 'number' &&
      menu.height > 0 &&
      typeof menu.top === 'number' &&
      menu.top >= 0 &&
      typeof menu.left === 'number' &&
      menu.left > 0
    ) {
      const effectiveStatusBar = Math.min(rawStatusBarHeight, menu.top);
      const gap = Math.min(20, Math.max(4, menu.top - effectiveStatusBar));
      const navBarHeight = Math.max(40, Math.round(menu.height + gap * 2));
      const rightSafePadding = Math.min(140, Math.max(96, Math.ceil(windowWidth - menu.left + 8)));
      return {
        statusBarHeight: effectiveStatusBar,
        windowWidth,
        windowHeight,
        navBarHeight,
        totalTopHeight: effectiveStatusBar + navBarHeight,
        rightSafePadding
      };
    }

    const fallbackStatusBar = rawStatusBarHeight > 0 ? rawStatusBarHeight : FALLBACK_METRICS.statusBarHeight;
    return {
      statusBarHeight: fallbackStatusBar,
      windowWidth,
      windowHeight,
      navBarHeight: FALLBACK_METRICS.navBarHeight,
      totalTopHeight: fallbackStatusBar + FALLBACK_METRICS.navBarHeight,
      rightSafePadding: FALLBACK_METRICS.rightSafePadding
    };
  } catch {
    return { ...FALLBACK_METRICS };
  }
}
