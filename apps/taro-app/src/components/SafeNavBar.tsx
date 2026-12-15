import { useMemo } from 'react';
import { View, Text } from '@tarojs/components';
import Taro from '@tarojs/taro';
import { isH5Preview } from '@/platform/cloud';

interface SafeNavBarProps {
  title: string;
  showBack?: boolean;
  subtitle?: string;
  rightSlot?: React.ReactNode;
}

interface NavMetrics {
  statusBarHeight: number;
  navBarHeight: number;
  rightSafePadding: number;
}

function getWeappNavMetrics(): NavMetrics {
  try {
    const win =
      typeof Taro.getWindowInfo === 'function'
        ? Taro.getWindowInfo()
        : Taro.getSystemInfoSync();
    const statusBarHeight = Math.max(20, win?.statusBarHeight ?? 44);
    const screenWidth = win?.windowWidth ?? 390;
    const menu =
      typeof Taro.getMenuButtonBoundingClientRect === 'function'
        ? Taro.getMenuButtonBoundingClientRect()
        : null;
    if (menu && menu.height > 0 && menu.top >= statusBarHeight) {
      const gap = menu.top - statusBarHeight;
      const navBarHeight = Math.max(40, menu.height + gap * 2);
      const rightSafePadding = Math.max(96, Math.ceil(screenWidth - menu.left + 8));
      return { statusBarHeight, navBarHeight, rightSafePadding };
    }
    return { statusBarHeight, navBarHeight: 44, rightSafePadding: 100 };
  } catch {
    return { statusBarHeight: 44, navBarHeight: 44, rightSafePadding: 100 };
  }
}

/**
 * 跨端安全导航栏（Court Editorial Sport）：
 * - 微信小程序端：动态读取系统 statusBarHeight 与右上角原生胶囊几何位置，精准适配灵动岛/刘海屏/全面屏。
 * - H5 浏览器预览端：绘制 1:1 真实尺寸（87×32px）微信胶囊占位框，确保视觉验收零遮挡。
 */
export function SafeNavBar({ title, showBack = false, subtitle, rightSlot }: SafeNavBarProps) {
  const h5 = isH5Preview();
  const metrics = useMemo<NavMetrics>(
    () => (h5 ? { statusBarHeight: 44, navBarHeight: 46, rightSafePadding: 0 } : getWeappNavMetrics()),
    [h5]
  );

  const handleBack = () => {
    Taro.navigateBack().catch(() => {
      Taro.redirectTo({ url: '/pages/home/index' });
    });
  };

  return (
    <View className='sticky top-0 z-30 bg-court-bg/95 backdrop-blur-md border-b border-court-line/80'>
      <View
        style={{ height: `${metrics.statusBarHeight}px` }}
        className='flex items-center justify-between px-4 text-[11px] text-court-muted select-none'
      >
        {h5 ? (
          <>
            <Text className='font-bold text-court-ink tabular-nums'>9:41</Text>
            <Text className='text-[10px] px-2 py-0.5 rounded-full bg-brand-50 text-brand-700 font-semibold border border-brand-100'>
              v7 视觉验收
            </Text>
          </>
        ) : null}
      </View>

      <View
        style={{ height: `${metrics.navBarHeight}px` }}
        className='px-4 flex items-center justify-between gap-2.5 relative'
      >
        <View
          style={!h5 ? { paddingRight: `${metrics.rightSafePadding}px` } : undefined}
          className='flex items-center gap-2.5 min-w-0 flex-1'
        >
          {showBack && (
            <View
              className='w-9 h-9 -ml-1 rounded-full bg-white border border-court-line flex items-center justify-center shadow-card active:scale-95 transition-transform flex-shrink-0'
              onClick={handleBack}
            >
              <Text className='text-[18px] font-bold text-court-ink leading-none -mt-0.5'>‹</Text>
            </View>
          )}
          <View className='min-w-0 flex-1'>
            <Text className='block text-[17px] font-extrabold text-court-ink truncate leading-tight tracking-tight'>
              {title}
            </Text>
            {subtitle && (
              <Text className='block text-[11px] text-court-muted truncate leading-tight mt-0.5'>
                {subtitle}
              </Text>
            )}
          </View>
          {rightSlot ? <View className='flex-shrink-0'>{rightSlot}</View> : null}
        </View>

        {h5 && (
          <View
            aria-label='WeChat Capsule Placeholder'
            className='w-[87px] h-[32px] rounded-full border border-court-line bg-white/90 flex items-center justify-around px-2 flex-shrink-0 select-none shadow-card'
          >
            <Text className='text-[12px] font-bold text-court-ink/70 tracking-widest'>•••</Text>
            <View className='w-[1px] h-3.5 bg-court-line' />
            <Text className='text-[12px] text-court-ink/70'>◎</Text>
          </View>
        )}
      </View>
    </View>
  );
}
