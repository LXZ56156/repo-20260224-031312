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
 * Apple HIG 极简毛玻璃导航栏：
 * - 与画布 #F2F2F7 自然融合，无生硬底边，不堆砌解释性副标题
 * - Weapp 端动态读取系统胶囊坐标，H5 端 1:1 模拟胶囊留白
 */
export function SafeNavBar({ title, showBack = false, subtitle, rightSlot }: SafeNavBarProps) {
  const h5 = isH5Preview();
  const metrics = useMemo<NavMetrics>(
    () => (h5 ? { statusBarHeight: 44, navBarHeight: 46, rightSafePadding: 0 } : getWeappNavMetrics()),
    [h5]
  );

  const handleBack = () => {
    Taro.navigateBack().catch(() => {
      Taro.switchTab({ url: '/pages/home/index' });
    });
  };

  const totalHeight = metrics.statusBarHeight + metrics.navBarHeight;

  return (
    <>
      <View
        style={{ height: `${totalHeight}px` }}
        className='fixed top-0 left-0 right-0 z-40 bg-court-bg/95 backdrop-blur-xl border-b border-court-line/60'
      >
        <View
          style={{ height: `${metrics.statusBarHeight}px` }}
          className='flex items-center justify-between px-4 text-[11px] text-court-muted select-none'
        >
          {h5 ? (
            <Text className='font-semibold text-court-ink tabular-nums'>9:41</Text>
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
                className='w-8 h-8 -ml-1 rounded-full bg-white/90 shadow-card flex items-center justify-center active:scale-90 transition-transform flex-shrink-0'
                onClick={handleBack}
              >
                <Text className='text-[19px] font-medium text-court-ink leading-none -mt-0.5'>‹</Text>
              </View>
            )}
            <View className='min-w-0 flex-1'>
              <Text
                className={`block font-bold text-court-ink truncate leading-tight tracking-tight ${
                  showBack ? 'text-[17px]' : 'text-[22px]'
                }`}
              >
                {title}
              </Text>
              {subtitle && (
                <Text className='block text-[11px] text-court-muted truncate leading-tight mt-0.5 tabular-nums'>
                  {subtitle}
                </Text>
              )}
            </View>
            {rightSlot ? <View className='flex-shrink-0'>{rightSlot}</View> : null}
          </View>

          {h5 && (
            <View
              aria-label='WeChat Capsule Placeholder'
              className='w-[87px] h-[32px] rounded-full bg-white/80 border border-black/10 flex items-center justify-around px-2 flex-shrink-0 select-none'
            >
              <Text className='text-[12px] font-bold text-court-ink/75 tracking-widest'>•••</Text>
              <View className='w-[1px] h-3.5 bg-black/10' />
              <Text className='text-[12px] text-court-ink/75'>◎</Text>
            </View>
          )}
        </View>
      </View>
      <View style={{ height: `${totalHeight}px` }} className='w-full flex-shrink-0' />
    </>
  );
}
