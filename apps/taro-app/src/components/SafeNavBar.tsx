import { useEffect, useState } from 'react';
import { View, Text } from '@tarojs/components';
import Taro from '@tarojs/taro';
import { ChevronLeft } from 'lucide-react-taro';
import { isH5Preview } from '@/platform/cloud';
import { getSafeWindowMetrics } from '../platform/windowMetrics';
import { COLORS } from '../theme/tokens';

interface SafeNavBarProps {
  title: string;
  showBack?: boolean;
  subtitle?: string;
  rightSlot?: React.ReactNode;
}

/**
 * Apple HIG 极简毛玻璃导航栏：
 * - 与画布 #F3F4F6 自然融合，无生硬底边，不堆砌解释性副标题
 * - Weapp 端动态读取系统胶囊坐标；桌面 H5 1:1 模拟胶囊留白；真机移动浏览器 H5 启用轻量真机顶栏
 */
export function SafeNavBar({ title, showBack = false, subtitle, rightSlot }: SafeNavBarProps) {
  const h5 = isH5Preview();
  const [metrics, setMetrics] = useState(() => getSafeWindowMetrics());

  useEffect(() => {
    if (!h5 || typeof window === 'undefined') return;
    const handleResize = () => {
      setMetrics(getSafeWindowMetrics());
    };
    window.addEventListener('resize', handleResize);
    return () => {
      window.removeEventListener('resize', handleResize);
    };
  }, [h5]);

  const handleBack = () => {
    try {
      if (Taro.getCurrentPages().length <= 1) {
        Taro.reLaunch({ url: '/pages/home/index' });
        return;
      }
    } catch {
      Taro.reLaunch({ url: '/pages/home/index' });
      return;
    }
    Taro.navigateBack().catch(() => {
      Taro.reLaunch({ url: '/pages/home/index' });
    });
  };

  const totalHeight = metrics.totalTopHeight;
  const showDesktopH5Chrome = h5 && !metrics.isMobileBrowserH5;
  const isVeryNarrow = metrics.windowWidth <= 340;
  const isCompactWidth = metrics.windowWidth <= 368;

  const titleSizeCls = showBack
    ? isVeryNarrow
      ? 'text-[17px]'
      : 'text-[18px]'
    : isVeryNarrow
    ? 'text-[19px]'
    : isCompactWidth
    ? 'text-[22px]'
    : 'text-[24px]';

  const navPadCls = isVeryNarrow ? 'px-4 gap-2' : 'px-5 gap-2.5';
  const glassBarFallbackCls = metrics.useSolidGlassFallback ? 'no-glass-fallback-bar' : '';
  const glassPillFallbackCls = metrics.useSolidGlassFallback ? 'no-glass-fallback' : '';

  return (
    <>
      <View
        style={{ height: `${totalHeight}px` }}
        className={`fixed top-0 left-0 right-0 z-40 ios-glass-bar ${glassBarFallbackCls}`}
      >
        <View
          style={{ height: `${metrics.statusBarHeight}px` }}
          className='flex items-end justify-between px-5 pb-1.5 text-[12px] text-court-muted select-none'
        >
          {showDesktopH5Chrome ? (
            <>
              <Text className='font-semibold text-court-ink tabular-nums'>9:41</Text>
              <View
                className='w-[92px] h-[24px] rounded-full'
                style={{ backgroundColor: COLORS.system.island }}
              />
              <Text className='text-[11px] font-semibold text-court-ink tabular-nums'>5G · 100%</Text>
            </>
          ) : null}
        </View>

        <View
          style={{ height: `${metrics.navBarHeight}px` }}
          className={`${navPadCls} flex items-center justify-between relative`}
        >
          <View
            style={!h5 ? { paddingRight: `${metrics.rightSafePadding}px` } : undefined}
            className='flex items-center gap-2 min-w-0 flex-1'
          >
            {showBack && (
              <View
                className='w-11 h-11 -ml-1.5 flex items-center justify-center tap-pill flex-shrink-0'
                onClick={handleBack}
              >
                <View
                  className={`w-9 h-9 rounded-full ios-glass-pill flex items-center justify-center ${glassPillFallbackCls}`}
                >
                  <ChevronLeft size={20} color={COLORS.court.ink} strokeWidth={2} />
                </View>
              </View>
            )}
            <View className='min-w-0 flex-1'>
              <Text
                className={`block font-extrabold text-court-ink truncate leading-tight tracking-tight ${titleSizeCls}`}
              >
                {title}
              </Text>
              {subtitle && (
                <Text className='block text-[11px] text-court-secondary truncate leading-tight mt-0.5 tabular-nums'>
                  {subtitle}
                </Text>
              )}
            </View>
            {rightSlot ? <View className='flex-shrink-0'>{rightSlot}</View> : null}
          </View>

          {showDesktopH5Chrome && (
            <View
              aria-label='WeChat Capsule Placeholder'
              className='w-[87px] h-[32px] rounded-full ios-glass-pill flex items-center justify-around px-2 flex-shrink-0 select-none'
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
