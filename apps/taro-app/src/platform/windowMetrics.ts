import Taro from '@tarojs/taro';

export interface SafeWindowMetrics {
  statusBarHeight: number;
  windowWidth: number;
  windowHeight: number;
  navBarHeight: number;
  totalTopHeight: number;
  rightSafePadding: number;
  isMobileBrowserH5: boolean;
  useSolidGlassFallback: boolean;
}

export type WindowMetrics = SafeWindowMetrics;

interface WeappDeviceInfoLike {
  platform?: string;
  benchmarkLevel?: number;
  system?: string;
}

const FALLBACK_METRICS: SafeWindowMetrics = {
  statusBarHeight: 44,
  windowWidth: 390,
  windowHeight: 844,
  navBarHeight: 44,
  totalTopHeight: 88,
  rightSafePadding: 100,
  isMobileBrowserH5: false,
  useSolidGlassFallback: false
};

let cachedLowEndAndroidWeapp: boolean | null = null;

/**
 * 判断当前是否运行在真实移动浏览器 H5（而非桌面浏览器或无头测试容器）。
 * 桌面预览 / Playwright 视觉验收保持桌面 UA，以保留 1:1 微信胶囊安全区模拟。
 */
export function isMobileBrowserH5(): boolean {
  if (process.env.TARO_ENV !== 'h5') return false;
  if (typeof navigator === 'undefined') return false;
  const ua = String(navigator.userAgent || '');
  return /iPhone|iPad|iPod|Android|Mobile|MicroMessenger/i.test(ua);
}

/**
 * 读取真机移动浏览器 env(safe-area-inset-top) 估算值，无刘海或普通浏览器回退为 10px 轻量呼吸间距。
 */
function measureMobileH5StatusBarHeight(): number {
  const defaultTop = 10;
  if (typeof document === 'undefined' || !document.body || typeof window === 'undefined') {
    return defaultTop;
  }
  try {
    const probe = document.createElement('div');
    probe.style.position = 'fixed';
    probe.style.top = '0';
    probe.style.left = '-9999px';
    probe.style.visibility = 'hidden';
    probe.style.pointerEvents = 'none';
    probe.style.paddingTop = 'env(safe-area-inset-top)';
    document.body.appendChild(probe);
    const computed = window.getComputedStyle(probe).paddingTop;
    document.body.removeChild(probe);
    const px = Number.parseFloat(computed);
    if (Number.isFinite(px) && px > defaultTop) {
      return Math.min(54, Math.round(px));
    }
  } catch {
    // ignore DOM probe error in non-browser runtimes
  }
  return defaultTop;
}

/**
 * 识别低端安卓微信小程序机型（缺少 backdrop-filter 或合成帧率偏低），
 * 仅使用 Taro.getDeviceInfo，避免依赖微信已废弃的系统信息同步接口。
 */
export function isLowEndAndroidWeapp(): boolean {
  if (process.env.TARO_ENV === 'h5') return false;
  if (cachedLowEndAndroidWeapp !== null) return cachedLowEndAndroidWeapp;
  try {
    const getDeviceInfoFn = (
      Taro as unknown as { getDeviceInfo?: () => WeappDeviceInfoLike }
    ).getDeviceInfo;
    const info = typeof getDeviceInfoFn === 'function' ? getDeviceInfoFn() : null;
    if (!info) {
      cachedLowEndAndroidWeapp = false;
      return false;
    }
    const platform = String(info.platform || '').toLowerCase();
    if (platform !== 'android') {
      cachedLowEndAndroidWeapp = false;
      return false;
    }
    const benchmark =
      typeof info.benchmarkLevel === 'number' && Number.isFinite(info.benchmarkLevel)
        ? info.benchmarkLevel
        : -1;
    const systemStr = String(info.system || '');
    const androidVerMatch = systemStr.match(/android\s+(\d+)/i);
    const androidMajor = androidVerMatch ? Number.parseInt(androidVerMatch[1], 10) : 0;
    const isLowBenchmark = benchmark > 0 && benchmark < 20;
    const isOldAndroid = androidMajor > 0 && androidMajor < 9;
    cachedLowEndAndroidWeapp = isLowBenchmark || isOldAndroid;
    return cachedLowEndAndroidWeapp;
  } catch {
    cachedLowEndAndroidWeapp = false;
    return false;
  }
}

/**
 * 跨端安全窗口与导航栏胶囊尺寸获取：
 * 仅使用 Taro.getWindowInfo / Taro.getDeviceInfo 与 Taro.getMenuButtonBoundingClientRect，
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
    const mobileH5 = isMobileBrowserH5();
    if (mobileH5) {
      const statusBarHeight = measureMobileH5StatusBarHeight();
      const navBarHeight = 48;
      return {
        statusBarHeight,
        windowWidth,
        windowHeight,
        navBarHeight,
        totalTopHeight: statusBarHeight + navBarHeight,
        rightSafePadding: 0,
        isMobileBrowserH5: true,
        useSolidGlassFallback: false
      };
    }
    return {
      statusBarHeight: 54,
      windowWidth,
      windowHeight,
      navBarHeight: 46,
      totalTopHeight: 100,
      rightSafePadding: 0,
      isMobileBrowserH5: false,
      useSolidGlassFallback: false
    };
  }

  const useSolidGlassFallback = isLowEndAndroidWeapp();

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
        rightSafePadding,
        isMobileBrowserH5: false,
        useSolidGlassFallback
      };
    }

    const fallbackStatusBar = rawStatusBarHeight > 0 ? rawStatusBarHeight : FALLBACK_METRICS.statusBarHeight;
    return {
      statusBarHeight: fallbackStatusBar,
      windowWidth,
      windowHeight,
      navBarHeight: FALLBACK_METRICS.navBarHeight,
      totalTopHeight: fallbackStatusBar + FALLBACK_METRICS.navBarHeight,
      rightSafePadding: FALLBACK_METRICS.rightSafePadding,
      isMobileBrowserH5: false,
      useSolidGlassFallback
    };
  } catch {
    return {
      ...FALLBACK_METRICS,
      useSolidGlassFallback
    };
  }
}
